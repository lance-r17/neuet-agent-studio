import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  installSimulatedVisualViewport,
  installSimulatedWindowMetrics,
  setSimulatedVisualViewport,
  setSimulatedWindowMetrics,
  setVisualViewport,
} from './support/simulateWkWebView';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function discoverExpectedScenarioOptionTestIds(): string[] {
  const tracesDir = path.join(REPO_ROOT, 'docs/factory/traces');
  const issueNumbers = fs
    .readdirSync(tracesDir)
    .map((file) => /^issue-(\d+)\.jsonl$/.exec(file))
    .filter((m): m is RegExpExecArray => Boolean(m))
    .map((m) => Number(m[1]));
  const featured = [4, 2, 3, 23].filter((num) => issueNumbers.includes(num));
  const remaining = issueNumbers
    .filter((num) => !featured.includes(num))
    .sort((a, b) => a - b);
  return [
    'scenario-option-launch_campaign',
    'scenario-option-full_stack_feature',
    ...[...featured, ...remaining].map((num) => `scenario-option-factory_issue_${num}`),
  ];
}

const FORBIDDEN_EMOJI_PATTERN =
  '[\\u{1F000}-\\u{1FAFF}\\u2600-\\u27BF\\u2B00-\\u2BFF\\uFE0F\\u200D\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]';

async function assertZeroEmojiInDom(page: Page, label: string) {
  const violations = await page.evaluate((pattern) => {
    const re = new RegExp(pattern, 'gu');
    const innerTextMatches = Array.from((document.body.innerText || '').matchAll(re), (m) => m[0]);
    const textContentMatches = Array.from(
      (document.body.textContent || '').matchAll(re),
      (m) => m[0],
    );
    return Array.from(new Set([...innerTextMatches, ...textContentMatches]));
  }, FORBIDDEN_EMOJI_PATTERN);

  expect(violations, `Expected zero emoji glyphs during "${label}"`).toEqual([]);
}

async function assertZeroCjkInDom(page: Page, label: string) {
  const violations = await page.evaluate(() => {
    const re = /[\u3400-\u9fff]/gu;
    const text = `${document.body.innerText || ''}\n${document.body.textContent || ''}`;
    return Array.from(new Set(Array.from(text.matchAll(re), (m) => m[0])));
  });

  expect(violations, `Expected zero CJK characters during "${label}"`).toEqual([]);
}

async function assertNoHorizontalOverflowAndUniqueIds(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const bodyOverflow = document.body.scrollWidth - window.innerWidth;
    const rootEl = document.getElementById('root');
    const rootWidth = rootEl ? rootEl.getBoundingClientRect().width : 0;
    const vvWidth = window.visualViewport?.width ?? window.innerWidth;
    const seen = new Map<string, number>();
    for (const el of Array.from(document.querySelectorAll('[id]'))) {
      seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    }
    const duplicateIds = Array.from(seen.entries())
      .filter(([, count]) => count > 1)
      .map(([id, count]) => `${id}:${count}`);
    return { docOverflow, bodyOverflow, rootWidth, vvWidth, duplicateIds };
  });

  expect(metrics.docOverflow, `Zero document horizontal overflow (${label})`).toBeLessThanOrEqual(0);
  expect(metrics.bodyOverflow, `Zero body horizontal overflow (${label})`).toBeLessThanOrEqual(0);
  expect(
    metrics.rootWidth,
    `#root width <= visualViewport.width + 1 (${label})`,
  ).toBeLessThanOrEqual(metrics.vvWidth + 1);
  expect(metrics.duplicateIds, `Zero duplicate HTML IDs (${label})`).toEqual([]);
}

async function assertMobileChromeNonOverlap(page: Page, label: string) {
  const topBarBox = await page.getByTestId('mobile-top-bar').boundingBox();
  const sheetLoc = page.getByTestId('snap-sheet');
  const sheetBox = await sheetLoc.boundingBox();
  const sheetDetent = await sheetLoc.getAttribute('data-sheet-detent');
  const dockBox = await page.getByTestId('mobile-dock').boundingBox();

  expect(topBarBox, `mobile-top-bar boundingBox (${label})`).not.toBeNull();
  expect(sheetBox, `snap-sheet boundingBox (${label})`).not.toBeNull();
  expect(dockBox, `mobile-dock boundingBox (${label})`).not.toBeNull();

  // Open SnapSheet must not overlap mobile-top-bar or mobile-dock vertically
  if (sheetDetent && sheetDetent !== 'collapsed') {
    expect(
      sheetBox!.y,
      `snap-sheet top >= mobile-top-bar bottom (${label})`,
    ).toBeGreaterThanOrEqual(topBarBox!.y + topBarBox!.height - 1);

    expect(
      sheetBox!.y + sheetBox!.height,
      `snap-sheet bottom <= mobile-dock top (${label})`,
    ).toBeLessThanOrEqual(dockBox!.y + 1);
  }

  const boxesOverlap = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) =>
    a.x < b.x + b.width - 1 &&
    a.x + a.width > b.x + 1 &&
    a.y < b.y + b.height - 1 &&
    a.y + a.height > b.y + 1;

  const gateLoc = page.getByTestId('approval-gate-card');
  if ((await gateLoc.count()) > 0 && (await gateLoc.isVisible())) {
    const gateBox = await gateLoc.boundingBox();
    expect(gateBox, `approval-gate-card boundingBox (${label})`).not.toBeNull();
    expect(
      boxesOverlap(gateBox!, topBarBox!),
      `approval-gate-card must not overlap mobile-top-bar (${label})`,
    ).toBe(false);
    expect(
      boxesOverlap(gateBox!, dockBox!),
      `approval-gate-card must not overlap mobile-dock (${label})`,
    ).toBe(false);
    if (sheetDetent && sheetDetent !== 'collapsed') {
      expect(
        boxesOverlap(gateBox!, sheetBox!),
        `approval-gate-card must not overlap open snap-sheet (${label})`,
      ).toBe(false);
    }
  }

  for (const popTestId of [
    'command-agent-popover',
    'command-presets-popover',
    'runtime-pill',
    'runtime-connection-popover',
  ] as const) {
    const popLoc = page.getByTestId(popTestId);
    if ((await popLoc.count()) > 0 && (await popLoc.isVisible())) {
      const popBox = await popLoc.boundingBox();
      expect(popBox, `${popTestId} boundingBox (${label})`).not.toBeNull();
      expect(
        boxesOverlap(popBox!, topBarBox!),
        `${popTestId} must not overlap mobile-top-bar (${label})`,
      ).toBe(false);
      expect(
        boxesOverlap(popBox!, dockBox!),
        `${popTestId} must not overlap mobile-dock (${label})`,
      ).toBe(false);
    }
  }

  const runtimePillLoc = page.getByTestId('runtime-pill');
  const runtimePopLoc = page.getByTestId('runtime-connection-popover');
  if (
    (await runtimePillLoc.count()) > 0 &&
    (await runtimePillLoc.isVisible()) &&
    (await runtimePopLoc.count()) > 0 &&
    (await runtimePopLoc.isVisible())
  ) {
    const pillBox = await runtimePillLoc.boundingBox();
    const rPopBox = await runtimePopLoc.boundingBox();
    expect(
      boxesOverlap(pillBox!, rPopBox!),
      `runtime-pill must not overlap runtime-connection-popover (${label})`,
    ).toBe(false);
    if (sheetDetent && sheetDetent !== 'collapsed') {
      expect(
        boxesOverlap(rPopBox!, sheetBox!),
        `runtime-connection-popover must not overlap open snap-sheet (${label})`,
      ).toBe(false);
    }
  }

  const replayPillLoc = page.getByTestId('stage-replay-pill');
  if ((await replayPillLoc.count()) > 0 && (await replayPillLoc.isVisible())) {
    const pillBox = await replayPillLoc.boundingBox();
    expect(pillBox, `stage-replay-pill boundingBox (${label})`).not.toBeNull();
    expect(
      boxesOverlap(pillBox!, topBarBox!),
      `stage-replay-pill must not overlap mobile-top-bar (${label})`,
    ).toBe(false);
    expect(
      boxesOverlap(pillBox!, dockBox!),
      `stage-replay-pill must not overlap mobile-dock (${label})`,
    ).toBe(false);
    if (sheetDetent && sheetDetent !== 'collapsed') {
      expect(
        boxesOverlap(pillBox!, sheetBox!),
        `stage-replay-pill must not overlap open snap-sheet (${label})`,
      ).toBe(false);
    }
  }

  for (const chipTestId of ['background-gate-chip', 'stage-replay-jump-gate'] as const) {
    const chipLoc = page.getByTestId(chipTestId);
    if ((await chipLoc.count()) > 0 && (await chipLoc.isVisible())) {
      const chipBox = await chipLoc.boundingBox();
      expect(chipBox, `${chipTestId} boundingBox (${label})`).not.toBeNull();
      expect(
        boxesOverlap(chipBox!, topBarBox!),
        `${chipTestId} must not overlap mobile-top-bar (${label})`,
      ).toBe(false);
      expect(
        boxesOverlap(chipBox!, dockBox!),
        `${chipTestId} must not overlap mobile-dock (${label})`,
      ).toBe(false);
      if (sheetDetent && sheetDetent !== 'collapsed') {
        expect(
          boxesOverlap(chipBox!, sheetBox!),
          `${chipTestId} must not overlap open snap-sheet (${label})`,
        ).toBe(false);
      }
    }
  }

  // Version D foreground callouts & caption must stay clear of all Mobile chrome + Gate card
  const stageBarLoc = page.getByTestId('mobile-stage-command-bar');
  const stageBarBox =
    (await stageBarLoc.count()) > 0 && (await stageBarLoc.isVisible())
      ? await stageBarLoc.boundingBox()
      : null;
  const activeGateBox =
    (await gateLoc.count()) > 0 && (await gateLoc.isVisible()) ? await gateLoc.boundingBox() : null;
  const overlayLocs = page.locator(
    '#stageHtmlOverlayLayer [data-testid^="stage-conversation-callout-"], #stageHtmlOverlayLayer [data-testid="stage-conversation-caption"]',
  );
  const overlayCount = await overlayLocs.count();
  for (let i = 0; i < overlayCount; i++) {
    const loc = overlayLocs.nth(i);
    if (!(await loc.isVisible())) continue;
    const tid = (await loc.getAttribute('data-testid')) || `stage-overlay-${i}`;
    const box = await loc.boundingBox();
    expect(box, `${tid} boundingBox (${label})`).not.toBeNull();
    expect(boxesOverlap(box!, topBarBox!), `${tid} vs mobile-top-bar (${label})`).toBe(false);
    expect(boxesOverlap(box!, dockBox!), `${tid} vs mobile-dock (${label})`).toBe(false);
    if (stageBarBox) {
      expect(boxesOverlap(box!, stageBarBox), `${tid} vs mobile-stage-command-bar (${label})`).toBe(false);
    }
    if (sheetDetent && sheetDetent !== 'collapsed') {
      expect(boxesOverlap(box!, sheetBox!), `${tid} vs open snap-sheet (${label})`).toBe(false);
    }
    if (activeGateBox) {
      expect(boxesOverlap(box!, activeGateBox), `${tid} vs approval-gate-card (${label})`).toBe(false);
    }
  }
}

async function assertMobileReplayChromeNonOverlap(page: Page, label: string) {
  const sheetDetent = await page.getByTestId('snap-sheet').getAttribute('data-sheet-detent');
  if (sheetDetent && sheetDetent !== 'collapsed') {
    await assertMobileChromeNonOverlap(page, label);
  }

  const lens = page.getByTestId('stage-memory-lens');
  const stageVp = page.locator('#stageViewport');
  await expect(lens, `stage-memory-lens visible (${label})`).toBeVisible();

  const pointerEvents = await lens.evaluate((el) => getComputedStyle(el).pointerEvents);
  expect(pointerEvents, `stage-memory-lens pointer-events (${label})`).toBe('none');

  const vpBox = await stageVp.boundingBox();
  const lensBox = await lens.boundingBox();
  expect(vpBox).not.toBeNull();
  expect(lensBox).not.toBeNull();

  // Memory Lens covers #stageViewport (inset 2px)
  expect(lensBox!.x).toBeGreaterThanOrEqual(vpBox!.x - 2);
  expect(lensBox!.y).toBeGreaterThanOrEqual(vpBox!.y - 2);
  expect(lensBox!.x + lensBox!.width).toBeLessThanOrEqual(vpBox!.x + vpBox!.width + 2);
  expect(lensBox!.y + lensBox!.height).toBeLessThanOrEqual(vpBox!.y + vpBox!.height + 2);

  // StageReplayPill is retired when Timeline sheet/bar owns transport
  const pill = page.getByTestId('stage-replay-pill');
  const hasVisiblePill = (await pill.count()) > 0 && (await pill.isVisible());
  if (hasVisiblePill) {
    const pillBox = await pill.boundingBox();
    expect(pillBox).not.toBeNull();
    expect(pillBox!.x).toBeGreaterThanOrEqual(lensBox!.x - 1);
    expect(pillBox!.y).toBeGreaterThanOrEqual(lensBox!.y - 1);
    expect(pillBox!.x + pillBox!.width).toBeLessThanOrEqual(lensBox!.x + lensBox!.width + 1);
    expect(pillBox!.y + pillBox!.height).toBeLessThanOrEqual(lensBox!.y + lensBox!.height + 1);
  } else {
    const deckVisible = await page.getByTestId('stage-timeline-deck').isVisible();
    const peekVisible = await page.getByTestId('mobile-timeline-peek').isVisible();
    const reopenVisible = await page.getByTestId('mobile-reopen-timeline-btn').isVisible();
    expect(
      deckVisible || peekVisible || reopenVisible,
      `Timeline split-sheet or reopen bar visible (${label})`,
    ).toBe(true);
  }

  const overlapCheck = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) =>
    a.x < b.x + b.width - 1 &&
    a.x + a.width > b.x + 1 &&
    a.y < b.y + b.height - 1 &&
    a.y + a.height > b.y + 1;

  const surfaceBoxes = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const id of [
    'mobile-top-bar',
    'mobile-dock',
    'mobile-stage-command-bar',
    'viewport-debug-pill',
  ] as const) {
    const loc = page.getByTestId(id);
    if ((await loc.count()) === 0 || !(await loc.isVisible())) continue;
    const box = await loc.boundingBox();
    expect(box, `${id} boundingBox (${label})`).not.toBeNull();
    surfaceBoxes.set(id, box!);
    if (hasVisiblePill) {
      const pillBox = await pill.boundingBox();
      expect(
        overlapCheck(pillBox!, box!),
        `stage-replay-pill must not overlap ${id} (${label})`,
      ).toBe(false);
    }
  }

  const debugBox = surfaceBoxes.get('viewport-debug-pill');
  if (debugBox) {
    for (const id of ['mobile-top-bar', 'mobile-dock', 'mobile-stage-command-bar'] as const) {
      const box = surfaceBoxes.get(id);
      if (!box) continue;
      expect(
        overlapCheck(debugBox, box),
        `viewport-debug-pill must not overlap ${id} (${label})`,
      ).toBe(false);
    }
  }
}

function parseCameraTransform(transformAttr: string | null): {
  x: number;
  y: number;
  scale: number;
} {
  const raw = transformAttr || '';
  const tr = raw.match(/translate\(([-\d.]+),\s*([-\d.]+)\)/);
  const sc = raw.match(/scale\(([-\d.]+)\)/);
  return {
    x: tr ? Number(tr[1]) : 0,
    y: tr ? Number(tr[2]) : 0,
    scale: sc ? Number(sc[1]) : 1,
  };
}

test.describe('Mobile Responsive Shell (< 1024px), Touch Stage & Deterministic Harness', () => {
  test('mounts mobile shell at 390x844 with zero overflow, 5-slot center-hero dock, Role Loadouts sheet, and Stage re-tap recenter', async ({
    page,
  }) => {
    await page.goto('./');

    const viewport = page.locator('#stageViewport');
    await expect(viewport).toHaveAttribute('data-viewport-mode', 'mobile');
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'stage');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'collapsed');
    await expect(page.locator('aside')).toHaveCount(0);

    await assertNoHorizontalOverflowAndUniqueIds(page, 'initial stage');
    await assertZeroEmojiInDom(page, 'initial stage');
    await assertZeroCjkInDom(page, 'initial stage');

    // Verify 5-slot symmetrical dock order and "Roles" label on 5th slot
    const dockButtons = page.locator('[data-testid="mobile-dock"] button');
    await expect(dockButtons).toHaveCount(5);
    await expect(dockButtons.nth(0)).toHaveAttribute('data-testid', 'dock-squads');
    await expect(dockButtons.nth(1)).toHaveAttribute('data-testid', 'dock-build');
    await expect(dockButtons.nth(2)).toHaveAttribute('data-testid', 'dock-stage');
    await expect(dockButtons.nth(3)).toHaveAttribute('data-testid', 'dock-agent');
    await expect(dockButtons.nth(4)).toHaveAttribute('data-testid', 'dock-dex');
    await expect(page.getByTestId('dock-dex')).toContainText('Roles');

    // Navigate across Squads, Agent, Roles (Dex), Build -> sheet opens and zero emojis / zero overflow hold
    await page.getByTestId('dock-squads').tap();
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'squads');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');
    await assertNoHorizontalOverflowAndUniqueIds(page, 'squads half sheet');
    await assertZeroEmojiInDom(page, 'squads half sheet');

    // Open Manage 10 Agents inline inside sheet
    await page.getByTestId('open-manage-team-btn').tap();
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'full');
    await expect(page.locator('#manageRosterGrid svg[data-portrait-agent]')).toHaveCount(10);
    await assertZeroEmojiInDom(page, 'manage team sheet');

    // Tap Roles (dock-dex) -> sheet title "Role Loadouts" & #roleCodexGrid visible
    await page.getByTestId('dock-dex').tap();
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'dex');
    await expect(page.locator('.snap-sheet__title')).toHaveText('Role Loadouts');
    await expect(page.locator('#roleCodexModal')).toBeVisible();
    await expect(page.locator('#roleCodexGrid')).toBeVisible();

    for (const roleId of ['orchestrator', 'builder', 'strategist', 'creator', 'auditor']) {
      await page.locator('#roleCodexModal').getByTestId(`role-tab-${roleId}`).tap();
      await assertNoHorizontalOverflowAndUniqueIds(page, `mobile role codex ${roleId}`);
      await assertZeroEmojiInDom(page, `mobile role codex ${roleId}`);
      await assertZeroCjkInDom(page, `mobile role codex ${roleId}`);
    }
    await assertMobileChromeNonOverlap(page, 'mobile role codex sheet');

    // First tap on Stage hero collapses open sheet
    await page.getByTestId('dock-stage').tap();
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'stage');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'collapsed');

    // Pan camera away via synthetic pointer drag, then re-tap Stage to recenter on selected agent
    await page.evaluate(() => {
      const vp = document.getElementById('stageViewport')!;
      vp.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'touch',
          clientX: 200,
          clientY: 300,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 220,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 220,
          bubbles: true,
        }),
      );
    });

    const pannedCam = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );

    await page.getByTestId('dock-stage').tap();
    const recenteredCam = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );
    expect(
      recenteredCam.x !== pannedCam.x || recenteredCam.y !== pannedCam.y,
      'Re-tapping Stage hero recenters camera on selected Agent',
    ).toBe(true);
  });

  test('renders Inspector Slot 2 MCP drawer at half and full detents on 390x844 with wrapping lock reasons, zero overflow, and zero sheet-to-dock overlap', async ({
    page,
  }) => {
    await page.goto('./?freeze=1&clock=09:42&agent=zoe&tab=agent&detent=half');
    const viewport = page.locator('#stageViewport');
    await expect(viewport).toHaveAttribute('data-viewport-mode', 'mobile');
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'agent');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');

    // Open Slot 2 MCP drawer inside half-detent SnapSheet
    await page.getByTestId('loadout-slot-mcp').tap();
    const mcpDrawer = page.getByTestId('loadout-drawer-mcp');
    await expect(mcpDrawer).toBeVisible();
    await expect(mcpDrawer.locator('.loadout-mcp-option')).toHaveCount(8);

    const checkMcpDrawerMetrics = async (detentLabel: string) => {
      const lockReason = page.getByTestId('mcp-lock-reason-mcp_sandbox');
      await lockReason.scrollIntoViewIfNeeded();
      await expect(lockReason).toBeVisible();
      await expect(lockReason).toContainText('Content-safety isolation');

      const wrapMetrics = await page.evaluate(() => {
        const reasonEl = document.querySelector(
          '[data-testid="mcp-lock-reason-mcp_sandbox"]',
        ) as HTMLElement | null;
        const optEl = document.querySelector(
          '[data-testid="mcp-option-mcp_sandbox"]',
        ) as HTMLElement | null;
        return {
          reasonScrollW: reasonEl?.scrollWidth ?? 0,
          reasonClientW: reasonEl?.clientWidth ?? 0,
          optScrollW: optEl?.scrollWidth ?? 0,
          optClientW: optEl?.clientWidth ?? 0,
        };
      });

      expect(
        wrapMetrics.reasonScrollW,
        `Lock reason wraps cleanly without horizontal overflow (${detentLabel})`,
      ).toBeLessThanOrEqual(wrapMetrics.reasonClientW + 1);
      expect(
        wrapMetrics.optScrollW,
        `MCP option card fits inside 390px sheet (${detentLabel})`,
      ).toBeLessThanOrEqual(wrapMetrics.optClientW + 1);

      await assertNoHorizontalOverflowAndUniqueIds(page, `agent Slot 2 drawer (${detentLabel})`);
      await assertMobileChromeNonOverlap(page, `agent Slot 2 drawer (${detentLabel})`);
      await assertZeroEmojiInDom(page, `agent Slot 2 drawer (${detentLabel})`);
      await assertZeroCjkInDom(page, `agent Slot 2 drawer (${detentLabel})`);
    };

    await checkMcpDrawerMetrics('half');

    // Expand SnapSheet to full detent and re-verify wrapping, zero overflow, and non-overlap
    await page.getByTestId('sheet-detent-toggle').tap();
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'full');
    await checkMcpDrawerMetrics('full');
  });

  test('supports floor tap (collapsed) vs Agent/Prop tap (peek -> half) choreography without touch hover tooltips', async ({
    page,
  }) => {
    await page.goto('./');
    const viewport = page.locator('#stageViewport');

    // 1. Tap unselected Agent on stage -> selects Miro and opens peek strip with Coffee action
    await page.getByTestId('stage-agent-miro').dispatchEvent('click');
    await expect(viewport).toHaveAttribute('data-selected-agent', 'miro');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'peek');
    await expect(page.locator('#inspTitle')).toContainText('Miro · AGENT 2');
    await expect(page.locator('#inspStateBadge')).toBeVisible();
    await expect(page.getByTestId('peek-primary-action')).toContainText('Coffee');
    await expect(page.locator('#propTooltip')).toHaveCount(0);

    // Expand peek -> half via sheet toggle
    await page.getByTestId('sheet-detent-toggle').tap();
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');
    await expect(page.locator('#loadoutSlotsGrid')).toBeVisible();

    // Collapse back to stage
    await page.getByTestId('dock-stage').tap();
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'collapsed');

    // 2. Tap walkable floor tile -> sheet stays collapsed and walk target ripple activates
    const floorTapPoint = await page.evaluate(() => {
      const slab = document.querySelector('[data-testid="stage-room-0-0"] polygon');
      if (!slab) return null;
      const r = slab.getBoundingClientRect();
      const offsets = [
        [0.5, 0.72],
        [0.58, 0.68],
        [0.42, 0.68],
        [0.5, 0.58],
        [0.62, 0.55],
      ];
      for (const [fx, fy] of offsets) {
        const x = Math.round(r.left + r.width * fx);
        const y = Math.round(r.top + r.height * fy);
        const hit = document.elementFromPoint(x, y);
        if (
          hit &&
          hit.closest('#floorSlabLayer') &&
          !hit.closest('.iso-prop') &&
          !hit.closest('.iso-agent') &&
          !hit.closest('[data-agent]')
        ) {
          return { x, y };
        }
      }
      return { x: Math.round(r.left + r.width * 0.5), y: Math.round(r.top + r.height * 0.72) };
    });
    expect(floorTapPoint).not.toBeNull();

    await page.touchscreen.tap(floorTapPoint!.x, floorTapPoint!.y);
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'collapsed');
    await expect(page.locator('#walkTargetLayer circle')).toBeAttached();

    // 3. Tap interactive Prop on stage -> opens peek strip with prop toggle action and zero hover tooltip
    await page.getByTestId('stage-prop-coffee_cart').first().dispatchEvent('click');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'peek');
    await expect(page.locator('#inspTitle')).toContainText('Espresso');
    await expect(page.locator('#inspActionBtn')).toBeVisible();
    await expect(page.locator('#propTooltip')).toHaveCount(0);
  });

  test('opens Room Module picker inside Build half-sheet and auto-pans target slot into unobstructed upper viewport', async ({
    page,
  }) => {
    await page.goto('./?freeze=1&clock=09:42');
    const viewport = page.locator('#stageViewport');

    await page.getByTestId('dock-build').tap();
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'build');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');

    // Enable Space Edit Mode
    await page.getByTestId('mobile-splice-toggle').tap();
    await expect(page.locator('#editModeBanner')).toBeVisible();

    // Tap first snap candidate slot
    const firstSnap = page.locator('#snapGhostLayer .snap-slot').first();
    const snapTestId = await firstSnap.getAttribute('data-testid');
    expect(snapTestId).toBeTruthy();
    await firstSnap.dispatchEvent('click');

    // Picker renders inside the SnapSheet at half detent
    const sheet = page.getByTestId('snap-sheet');
    await expect(sheet).toHaveAttribute('data-sheet-detent', 'half');
    await expect(sheet.locator('#roomPickerPopover')).toBeVisible();
    await assertZeroEmojiInDom(page, 'mobile room picker sheet');

    // Target snap slot sits in the unobstructed upper half above the sheet
    const sheetBox = await sheet.boundingBox();
    const targetSnapBox = await page.getByTestId(snapTestId!).boundingBox();
    expect(sheetBox).not.toBeNull();
    expect(targetSnapBox).not.toBeNull();
    const slotCenterY = targetSnapBox!.y + targetSnapBox!.height * 0.5;
    expect(slotCenterY).toBeGreaterThan(40);
    expect(slotCenterY).toBeLessThan(sheetBox!.y);

    // Confirm snapping a 5th Room Module
    await sheet.locator('#pickerGrid button').first().tap();
    await expect(page.locator('#activeRoomCountTag')).toHaveText('5 ROOMS');
  });

  test('supports pointer drag-pan, synthetic 2-pointer pinch-zoom, Follow toggle, and ?freeze=1&clock=09:42 determinism', async ({
    page,
  }) => {
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&agent=kai&tab=stage&detent=collapsed');

    await expect(page.locator('body')).toHaveAttribute('data-freeze', 'true');
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'cyber');
    await expect(page.locator('#liveClock')).toHaveText('09:42');
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-selected-agent', 'kai');

    // Follow toggle updates data-follow-agent
    await page.getByTestId('mobile-follow-toggle').tap();
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-follow-agent', 'true');
    await page.getByTestId('mobile-follow-toggle').tap();
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-follow-agent', 'false');

    const initialPinchBase = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );
    expect(initialPinchBase.scale).toBeGreaterThan(1.85);
    expect(initialPinchBase.scale).toBeLessThanOrEqual(2.4);

    // 1. Synthetic 2-pointer pinch spread zooms smoothly beyond 2.0x (above legacy 1.85x cap)
    await page.evaluate(() => {
      const vp = document.getElementById('stageViewport')!;
      vp.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 11,
          pointerType: 'touch',
          clientX: 165,
          clientY: 360,
          bubbles: true,
        }),
      );
      vp.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 12,
          pointerType: 'touch',
          clientX: 225,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 11,
          pointerType: 'touch',
          clientX: 140,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 12,
          pointerType: 'touch',
          clientX: 250,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 11,
          pointerType: 'touch',
          clientX: 140,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 12,
          pointerType: 'touch',
          clientX: 250,
          clientY: 360,
          bubbles: true,
        }),
      );
    });

    const midPinch = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );
    expect(midPinch.scale).toBeGreaterThan(initialPinchBase.scale);
    expect(midPinch.scale).toBeGreaterThan(2.4);
    expect(midPinch.scale).toBeLessThanOrEqual(4.0);

    // 2. Wide 2-pointer pinch clamps cleanly at PORTRAIT_MAX_ZOOM (4.0) with zero overflow
    await page.evaluate(() => {
      const vp = document.getElementById('stageViewport')!;
      vp.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 21,
          pointerType: 'touch',
          clientX: 180,
          clientY: 360,
          bubbles: true,
        }),
      );
      vp.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 22,
          pointerType: 'touch',
          clientX: 210,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 21,
          pointerType: 'touch',
          clientX: 40,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 22,
          pointerType: 'touch',
          clientX: 350,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 21,
          pointerType: 'touch',
          clientX: 40,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 22,
          pointerType: 'touch',
          clientX: 350,
          clientY: 360,
          bubbles: true,
        }),
      );
    });

    const maxPinch = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );
    expect(maxPinch.scale).toBe(4.0);
    await assertNoHorizontalOverflowAndUniqueIds(page, '4.0x max pinch zoom');
  });

  test('keeps bottom dock and desktop bottom HUD 100% unclipped across iPhone single-screen, Safari toolbar, and dual-screen viewports', async ({
    page,
  }) => {
    const viewportsToVerify = [
      { label: 'standard iPhone portrait (390x844)', width: 390, height: 844, expectedMode: 'mobile' },
      { label: 'short iOS Safari toolbar (390x664)', width: 390, height: 664, expectedMode: 'mobile' },
      { label: 'unfolded dual-screen mobile (780x844)', width: 780, height: 844, expectedMode: 'mobile' },
      { label: 'short dual/landscape mobile (844x390)', width: 844, height: 390, expectedMode: 'mobile' },
      { label: 'unfolded dual-screen desktop breakpoint (1024x664)', width: 1024, height: 664, expectedMode: 'desktop' },
    ] as const;

    await page.goto('./?freeze=1&clock=09:42');

    for (const vp of viewportsToVerify) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.locator('#stageViewport')).toHaveAttribute(
        'data-viewport-mode',
        vp.expectedMode,
      );
      await expect
        .poll(
          () => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')),
          { message: `--app-height synced on ${vp.label}` },
        )
        .toBe(`${vp.height}px`);

      // Verify document has zero vertical or horizontal overflow
      const layoutCheck = await page.evaluate(() => ({
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        docScrollW: document.documentElement.scrollWidth,
        docScrollH: document.documentElement.scrollHeight,
        bodyScrollW: document.body.scrollWidth,
        bodyScrollH: document.body.scrollHeight,
      }));

      expect(
        layoutCheck.docScrollH,
        `Zero vertical document overflow on ${vp.label}`,
      ).toBeLessThanOrEqual(layoutCheck.innerH);
      expect(
        layoutCheck.bodyScrollH,
        `Zero vertical body overflow on ${vp.label}`,
      ).toBeLessThanOrEqual(layoutCheck.innerH);
      expect(
        layoutCheck.docScrollW,
        `Zero horizontal document overflow on ${vp.label}`,
      ).toBeLessThanOrEqual(layoutCheck.innerW);
      expect(
        layoutCheck.bodyScrollW,
        `Zero horizontal body overflow on ${vp.label}`,
      ).toBeLessThanOrEqual(layoutCheck.innerW);

      if (vp.expectedMode === 'mobile') {
        const dock = page.getByTestId('mobile-dock');
        const stageHeroBtn = page.getByTestId('dock-stage');
        await expect(dock).toBeVisible();
        await expect(stageHeroBtn).toBeVisible();

        const dockBox = await dock.boundingBox();
        const heroBox = await stageHeroBtn.boundingBox();
        expect(dockBox, `MobileDock bounding box exists on ${vp.label}`).not.toBeNull();
        expect(heroBox, `Stage hero button bounding box exists on ${vp.label}`).not.toBeNull();

        expect(dockBox!.y).toBeGreaterThanOrEqual(0);
        expect(
          dockBox!.y + dockBox!.height,
          `MobileDock bottom (${dockBox!.y + dockBox!.height}) <= innerHeight (${vp.height}) on ${vp.label}`,
        ).toBeLessThanOrEqual(vp.height);

        expect(heroBox!.y).toBeGreaterThanOrEqual(0);
        expect(
          heroBox!.y + heroBox!.height,
          `Stage hero button unclipped on ${vp.label}`,
        ).toBeLessThanOrEqual(vp.height);

        // Verify opening full-detent sheet on short/dual viewports still keeps MobileDock 100% visible & unclipped
        await page.getByTestId('dock-build').tap();
        await page.getByTestId('sheet-detent-toggle').tap();
        const dockBoxWithFullSheet = await dock.boundingBox();
        expect(dockBoxWithFullSheet).not.toBeNull();
        expect(dockBoxWithFullSheet!.y + dockBoxWithFullSheet!.height).toBeLessThanOrEqual(
          vp.height,
        );
        await page.getByTestId('dock-stage').tap();
      } else {
        const bottomDock = page.getByTestId('desktop-bottom-dock');
        const targetLabel = page.getByTestId('command-target-selected');
        await expect(bottomDock).toBeVisible();
        await expect(targetLabel).toBeVisible();

        const barBox = await bottomDock.boundingBox();
        const agentBox = await targetLabel.boundingBox();
        expect(barBox, `Desktop bottom dock exists on ${vp.label}`).not.toBeNull();
        expect(agentBox, `command-target-selected exists on ${vp.label}`).not.toBeNull();

        expect(barBox!.height).toBeLessThanOrEqual(52);
        expect(barBox!.y).toBeGreaterThanOrEqual(0);
        expect(
          barBox!.y + barBox!.height,
          `Desktop bottom bar (${barBox!.y + barBox!.height}) <= innerHeight (${vp.height}) on ${vp.label}`,
        ).toBeLessThanOrEqual(vp.height);
        expect(agentBox!.y).toBeGreaterThanOrEqual(0);
        expect(agentBox!.y + agentBox!.height).toBeLessThanOrEqual(vp.height);
      }
    }
  });
});

test.describe('WKWebView dual-monitor divergence', () => {
  test('contains MobileShell strictly inside visualViewport across 780->390, 980->390, 980->664x390, and 1120->780 (+44 offsetLeft) without horizontal scroll', async ({
    page,
  }) => {
    const scenarios = [
      {
        label: '780x844 layout -> 390x844 vv (portrait)',
        layoutW: 780,
        layoutH: 844,
        vvW: 390,
        vvH: 844,
        offsetLeft: 0,
        expectedOrientation: 'portrait',
      },
      {
        label: '980x844 layout -> 390x844 vv (Chrome iOS 980px portrait)',
        layoutW: 980,
        layoutH: 844,
        vvW: 390,
        vvH: 844,
        offsetLeft: 0,
        expectedOrientation: 'portrait',
      },
      {
        label: '980x844 layout -> 664x390 vv (non-portrait)',
        layoutW: 980,
        layoutH: 844,
        vvW: 664,
        vvH: 390,
        offsetLeft: 0,
        expectedOrientation: 'landscape',
      },
      {
        label: '1120x664 layout -> 780x664 vv (+44 offsetLeft)',
        layoutW: 1120,
        layoutH: 664,
        vvW: 780,
        vvH: 664,
        offsetLeft: 44,
        expectedOrientation: 'landscape',
      },
    ] as const;

    await installSimulatedVisualViewport(page, {
      width: scenarios[0].vvW,
      height: scenarios[0].vvH,
      offsetLeft: scenarios[0].offsetLeft,
      offsetTop: 0,
      scale: 1,
    });
    await page.setViewportSize({ width: scenarios[0].layoutW, height: scenarios[0].layoutH });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight');

    for (const sc of scenarios) {
      await page.setViewportSize({ width: sc.layoutW, height: sc.layoutH });
      await setVisualViewport(page, {
        width: sc.vvW,
        height: sc.vvH,
        offsetLeft: sc.offsetLeft,
        offsetTop: 0,
        scale: 1,
      });

      // (1) --app-width & --app-offset-left match expected visible pane px
      await expect
        .poll(
          () =>
            page.evaluate(() => ({
              appWidth: document.documentElement.style.getPropertyValue('--app-width'),
              appOffsetLeft: document.documentElement.style.getPropertyValue('--app-offset-left'),
            })),
          { message: `CSS vars synced for ${sc.label}` },
        )
        .toEqual({
          appWidth: `${sc.vvW}px`,
          appOffsetLeft: `${sc.offsetLeft}px`,
        });

      // (2) mobile-shell mounted (never desktop-shell, even when layoutW is 1120 >= 1024)
      const mobileShell = page.getByTestId('mobile-shell');
      await expect(mobileShell, `mobile-shell mounted (${sc.label})`).toBeVisible();
      await expect(page.getByTestId('desktop-shell'), `no desktop-shell (${sc.label})`).toHaveCount(
        0,
      );
      await expect(mobileShell).toHaveAttribute('data-mobile-orientation', sc.expectedOrientation);
      await assertNoHorizontalOverflowAndUniqueIds(page, sc.label);

      // QuickDispatchBar is retired; collapsed stage renders compact single-row mobile-stage-command-bar
      await expect(page.getByTestId('quick-dispatch-bar')).toHaveCount(0);
      const stageBarBox = await page.getByTestId('mobile-stage-command-bar').boundingBox();
      expect(stageBarBox).not.toBeNull();
      expect(stageBarBox!.height).toBeLessThanOrEqual(44);

      // (3) Key chrome surfaces stay strictly within [offsetLeft - 1, offsetLeft + vv.width + 1]
      const boundedTestIds = [
        'mobile-top-bar',
        'mobile-clock-pill',
        'mobile-theme-switcher',
        'mobile-stage-command-bar',
        'mobile-dock',
        'dock-dex',
      ] as const;

      for (const testId of boundedTestIds) {
        const box = await page.getByTestId(testId).boundingBox();
        expect(box, `${testId} visible (${sc.label})`).not.toBeNull();
        expect(
          box!.x,
          `${testId} left >= ${sc.offsetLeft - 1} (${sc.label})`,
        ).toBeGreaterThanOrEqual(sc.offsetLeft - 1);
        expect(
          box!.x + box!.width,
          `${testId} right <= ${sc.offsetLeft + sc.vvW + 1} (${sc.label})`,
        ).toBeLessThanOrEqual(sc.offsetLeft + sc.vvW + 1);
      }

      // (4) Zero internal bar horizontal overflow when vv.width >= 540
      if (sc.vvW >= 540) {
        const barMetrics = await page.evaluate(() => {
          const ids = ['mobile-stage-command-bar', 'mobile-top-bar', 'mobile-dock'];
          return ids.map((id) => {
            const el = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
            return {
              id,
              scrollWidth: el?.scrollWidth ?? 0,
              clientWidth: el?.clientWidth ?? 0,
            };
          });
        });

        for (const m of barMetrics) {
          expect(
            m.scrollWidth,
            `${m.id} scrollWidth (${m.scrollWidth}) <= clientWidth + 1 (${m.clientWidth + 1}) on ${sc.label}`,
          ).toBeLessThanOrEqual(m.clientWidth + 1);
        }
      }

      // (5) Programmatic window.scrollTo(200, 0) stays locked at scrollLeft === 0
      const scrollLeftAfterAttempt = await page.evaluate(() => {
        window.scrollTo(200, 0);
        return document.scrollingElement?.scrollLeft ?? 0;
      });
      expect(scrollLeftAfterAttempt, `scrollLeft locked to 0 (${sc.label})`).toBe(0);
    }
  });

  test('reframes camera cleanly on 390x844 <-> 844x390 orientation rotation without stranding portrait zoom', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42');

    const mobileShell = page.getByTestId('mobile-shell');
    await expect(mobileShell).toHaveAttribute('data-mobile-orientation', 'portrait');
    const portraitCam = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );
    expect(portraitCam.scale).toBeGreaterThan(1.85);

    // Rotate into landscape (844x390) -> camera resets to 1.02x instead of stranding ~2.02x portrait zoom
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(mobileShell).toHaveAttribute('data-mobile-orientation', 'landscape');
    await expect
      .poll(async () =>
        parseCameraTransform(await page.locator('#cameraGroup').getAttribute('transform')).scale,
      )
      .toBe(1.02);

    // Rotate back into portrait (390x844) -> reframes portrait stage zoom > 1.85x
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(mobileShell).toHaveAttribute('data-mobile-orientation', 'portrait');
    await expect
      .poll(async () =>
        parseCameraTransform(await page.locator('#cameraGroup').getAttribute('transform')).scale,
      )
      .toBeGreaterThan(1.85);
  });

  test('renders ?debugViewport=1 diagnostic pill inside visible Mobile bounds at 390x844 and 980->390 divergence with zero chrome overlap', async ({
    page,
  }) => {
    const rectsOverlap = (
      a: { x: number; y: number; width: number; height: number },
      b: { x: number; y: number; width: number; height: number },
    ) =>
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y;

    await installSimulatedVisualViewport(page, {
      width: 390,
      height: 844,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });

    for (const layoutW of [390, 980]) {
      await page.setViewportSize({ width: layoutW, height: 844 });
      await page.goto('./?freeze=1&clock=09:42&debugViewport=1');

      const pill = page.getByTestId('viewport-debug-pill');
      await expect(pill).toBeVisible();
      await expect(pill).toContainText('mode: mobile');
      await expect(pill).toContainText(`inner: ${layoutW}x844`);
      await expect(pill).toContainText(`client: ${layoutW}x844`);
      await expect(pill).toContainText('dvh: 844');
      await expect(pill).toContainText('vv: 390x844@1.00 (+0,0)');
      await expect(pill).toContainText('app: 390x844 (+0,0)');
      await expect(pill).toContainText('outer:');
      await assertZeroEmojiInDom(page, `debugViewport mobile ${layoutW}->390`);

      const pillBoxCollapsed = await pill.boundingBox();
      const topBarBox = await page.getByTestId('mobile-top-bar').boundingBox();
      const stageBarBox = await page.getByTestId('mobile-stage-command-bar').boundingBox();
      const dockBox = await page.getByTestId('mobile-dock').boundingBox();

      expect(pillBoxCollapsed).not.toBeNull();
      expect(topBarBox).not.toBeNull();
      expect(stageBarBox).not.toBeNull();
      expect(dockBox).not.toBeNull();

      expect(pillBoxCollapsed!.x).toBeGreaterThanOrEqual(0);
      expect(pillBoxCollapsed!.x + pillBoxCollapsed!.width).toBeLessThanOrEqual(390);
      expect(pillBoxCollapsed!.y).toBeGreaterThanOrEqual(0);
      expect(pillBoxCollapsed!.y + pillBoxCollapsed!.height).toBeLessThanOrEqual(844);

      expect(rectsOverlap(pillBoxCollapsed!, topBarBox!)).toBe(false);
      expect(rectsOverlap(pillBoxCollapsed!, stageBarBox!)).toBe(false);
      expect(rectsOverlap(pillBoxCollapsed!, dockBox!)).toBe(false);

      // Open peek sheet by tapping stage Agent and verify zero overlap with peek snap-sheet
      await page.getByTestId('stage-agent-miro').dispatchEvent('click');
      await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'peek');
      const sheetPeekBox = await page.getByTestId('snap-sheet').boundingBox();
      const pillBoxPeek = await pill.boundingBox();
      expect(sheetPeekBox).not.toBeNull();
      expect(pillBoxPeek).not.toBeNull();
      expect(rectsOverlap(pillBoxPeek!, sheetPeekBox!)).toBe(false);
      expect(rectsOverlap(pillBoxPeek!, topBarBox!)).toBe(false);
      expect(rectsOverlap(pillBoxPeek!, dockBox!)).toBe(false);
    }
  });

  test('expands MobileShell to full 844px portrait visualViewport height and reframes camera cleanly when rotating from non-portrait (1120x664 -> 980x664 stale layout, vv 390x844)', async ({
    page,
  }) => {
    await installSimulatedVisualViewport(page, {
      width: 780,
      height: 664,
      offsetLeft: 44,
      offsetTop: 0,
      scale: 1,
    });
    await page.setViewportSize({ width: 1120, height: 664 });
    await page.goto('./?freeze=1&clock=09:42&debugViewport=1');

    const mobileShell = page.getByTestId('mobile-shell');
    await expect(mobileShell).toHaveAttribute('data-mobile-orientation', 'landscape');
    const landscapeZoom = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    ).scale;
    expect(landscapeZoom).toBe(1.02);

    // Rotate from non-portrait (1120x664, vv=780x664) -> portrait where WKWebView layout height stays stuck at 664px
    // while visualViewport settles to the full 390x844 portrait screen
    await page.setViewportSize({ width: 980, height: 664 });
    await page.evaluate(() => {
      window.dispatchEvent(new Event('orientationchange'));
    });
    await setVisualViewport(page, {
      width: 390,
      height: 844,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });

    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')))
      .toBe('844px');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-width')))
      .toBe('390px');

    await expect(mobileShell).toHaveAttribute('data-mobile-orientation', 'portrait');

    const shellBox = await mobileShell.boundingBox();
    const dockBox = await page.getByTestId('mobile-dock').boundingBox();
    expect(shellBox).not.toBeNull();
    expect(dockBox).not.toBeNull();
    expect(shellBox!.width).toBe(390);
    expect(shellBox!.height).toBe(844);
    expect(dockBox!.y + dockBox!.height).toBeGreaterThanOrEqual(843);
    expect(dockBox!.y + dockBox!.height).toBeLessThanOrEqual(845);

    // Camera reframes to portrait auto-fit zoom (> 1.85x) across the full 736px stage height instead of stranding 1.02x landscape zoom
    await expect
      .poll(async () =>
        parseCameraTransform(await page.locator('#cameraGroup').getAttribute('transform')).scale,
      )
      .toBeGreaterThan(1.85);

    // 6-line ViewportDebugPill reflects stale 980x664 layout/dvh vs full 390x844 vv/app
    const pill = page.getByTestId('viewport-debug-pill');
    await expect(pill).toContainText('mode: mobile');
    await expect(pill).toContainText('inner: 980x664');
    await expect(pill).toContainText('dvh: 664');
    await expect(pill).toContainText('vv: 390x844@1.00 (+0,0)');
    await expect(pill).toContainText('app: 390x844 (+0,0)');
  });

  test('keeps bottom dock tabs unclipped inside 669x547 WKWebView vv.height and expands cleanly to 669x749 with zero html/body scrollHeight feedback', async ({
    page,
  }) => {
    await installSimulatedWindowMetrics(page, {
      innerWidth: 669,
      innerHeight: 547,
      outerWidth: 669,
      outerHeight: 871,
    });
    await installSimulatedVisualViewport(page, {
      width: 669,
      height: 547,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&debugViewport=1');

    const mobileShell = page.getByTestId('mobile-shell');
    await expect(mobileShell).toBeVisible();

    // 1. When WKWebView clips at 669x547, #root clamps strictly to 669x547 so all 5 bottom dock tabs stay 100% visible!
    const clampedVars = await page.evaluate(() => ({
      appWidth: document.documentElement.style.getPropertyValue('--app-width'),
      appHeight: document.documentElement.style.getPropertyValue('--app-height'),
      docScrollH: document.documentElement.scrollHeight,
      bodyScrollH: document.body.scrollHeight,
      bodyScrollW: document.body.scrollWidth,
    }));
    expect(clampedVars.appWidth).toBe('669px');
    expect(clampedVars.appHeight).toBe('547px');
    expect(clampedVars.docScrollH).toBeLessThanOrEqual(547);
    expect(clampedVars.bodyScrollH).toBeLessThanOrEqual(547);
    expect(clampedVars.bodyScrollW).toBeLessThanOrEqual(669);

    const clampedRootBox = await page.locator('#root').boundingBox();
    const clampedShellBox = await mobileShell.boundingBox();
    const clampedDockBox = await page.getByTestId('mobile-dock').boundingBox();
    expect(clampedRootBox).not.toBeNull();
    expect(clampedShellBox).not.toBeNull();
    expect(clampedDockBox).not.toBeNull();
    expect(clampedRootBox!.width).toBe(669);
    expect(clampedRootBox!.height).toBe(547);
    expect(clampedShellBox!.width).toBe(669);
    expect(clampedShellBox!.height).toBe(547);
    expect(clampedDockBox!.y + clampedDockBox!.height).toBeLessThanOrEqual(547);

    // Every bottom dock tab & single-row mobile-stage-command-bar stays completely inside the 547px native WKWebView clip height
    await expect(page.getByTestId('quick-dispatch-bar')).toHaveCount(0);
    for (const tabId of [
      'mobile-stage-command-bar',
      'dock-squads',
      'dock-build',
      'dock-stage',
      'dock-agent',
      'dock-dex',
    ] as const) {
      const box = await page.getByTestId(tabId).boundingBox();
      expect(box, `${tabId} visible at 669x547`).not.toBeNull();
      expect(box!.y + box!.height, `${tabId} unclipped <= 547px`).toBeLessThanOrEqual(547);
    }

    const pill = page.getByTestId('viewport-debug-pill');
    await expect(pill).toContainText('mode: mobile');
    await expect(pill).toContainText('inner: 669x547');
    await expect(pill).toContainText('client: 871x547');
    await expect(pill).toContainText('dvh: 547');
    await expect(pill).toContainText('vv: 669x547@1.00 (+0,0)');
    await expect(pill).toContainText('app: 669x547 (+0,0)');
    await expect(pill).toContainText('outer: 669x871');

    // 2. When vv expands to 669x749 (while layout viewport stays 871x547), #root expands cleanly to 669x749
    //    AND html, body scrollHeight stays <= 547 (zero vertical oscillation feedback into WKWebView!)
    await setSimulatedWindowMetrics(page, { innerHeight: 749 });
    await setVisualViewport(page, { width: 669, height: 749, scale: 1 });

    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')))
      .toBe('749px');
    await expect(mobileShell).toHaveAttribute('data-mobile-orientation', 'portrait');

    const expandedMetrics = await page.evaluate(() => ({
      docScrollH: document.documentElement.scrollHeight,
      bodyScrollH: document.body.scrollHeight,
    }));
    expect(expandedMetrics.docScrollH).toBeLessThanOrEqual(547);
    expect(expandedMetrics.bodyScrollH).toBeLessThanOrEqual(547);

    const expandedRootBox = await page.locator('#root').boundingBox();
    const expandedDockBox = await page.getByTestId('mobile-dock').boundingBox();
    expect(expandedRootBox).not.toBeNull();
    expect(expandedDockBox).not.toBeNull();
    expect(expandedRootBox!.width).toBe(669);
    expect(expandedRootBox!.height).toBe(749);
    expect(expandedDockBox!.y + expandedDockBox!.height).toBeGreaterThanOrEqual(748);
    expect(expandedDockBox!.y + expandedDockBox!.height).toBeLessThanOrEqual(750);
    await expect(pill).toContainText('app: 669x749 (+0,0)');
  });

  test('renders spatial loops, Outbox Station, in-flow Relay Dossier triggers, and bridge locks at 390x844 & WKWebView divergence with zero overflow', async ({
    page,
  }) => {
    await installSimulatedVisualViewport(page, {
      width: 390,
      height: 844,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });
    await page.setViewportSize({ width: 980, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&preset=mega&loop=all&tab=agent&detent=half');

    await expect(page.getByTestId('mobile-shell')).toBeVisible();
    await expect(page.getByTestId('output-outbox-station')).toContainText('OUTPUT #8');
    await expect(page.getByTestId('holo-consensus-prism')).toBeVisible();
    await expect(page.getByTestId('smart-transfer-portal').first()).toBeVisible();
    await expect(page.locator('#depthSortedLayer [data-relay-label="Research Dossier"]').first()).toBeVisible();
    await expect(page.getByTestId('execution-field-focus-0-2')).toHaveAttribute(
      'data-field-active',
      'true',
    );

    const relayBtn = page.getByTestId('inspector-relay-dossier-btn');
    const outboxBtn = page.getByTestId('inspector-seal-output-btn');
    await relayBtn.scrollIntoViewIfNeeded();
    await expect(relayBtn).toBeVisible();
    await expect(outboxBtn).toBeVisible();
    await relayBtn.tap();
    await expect(page.locator('#depthSortedLayer [data-relay-label="Build Dossier"]').first()).toBeVisible();

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile 980->390 mega ?loop=all');
    await assertMobileChromeNonOverlap(page, 'mobile 980->390 mega ?loop=all');
    await assertZeroEmojiInDom(page, 'mobile 980->390 mega ?loop=all');
    await assertZeroCjkInDom(page, 'mobile 980->390 mega ?loop=all');

    // Standard 390x844 Build sheet bridge-lock verification on lshape
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&preset=lshape&splice=1&tab=build&detent=half');
    await expect(page.getByTestId('module-remove-0-0')).toBeDisabled();
    await expect(page.getByTestId('module-remove-1-0')).toBeEnabled();

    await page.getByTestId('module-swap-0-0').tap();
    await expect(page.locator('#pickerDeleteBtn')).toBeDisabled();
    await expect(page.getByTestId('picker-bridge-lock-note')).toBeVisible();
    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile 390x844 lshape bridge picker');
    await assertMobileChromeNonOverlap(page, 'mobile 390x844 lshape bridge picker');
  });

  test('supports Mobile Step 3 Prompt pill, Approval Gate non-overlap at 390x844, Outputs archival, and soft-keyboard camera preservation', async ({
    page,
  }) => {
    const rectsOverlap = (
      a: { x: number; y: number; width: number; height: number },
      b: { x: number; y: number; width: number; height: number },
    ) =>
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y;

    await installSimulatedVisualViewport(page, {
      width: 390,
      height: 844,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });
    await page.setViewportSize({ width: 390, height: 844 });

    // 1. Mobile 390x844 ?scenario=hitl: verify 244px approval-gate-card non-overlap against all mobile stage controls
    await page.goto('./?freeze=1&clock=09:42&preset=mega&scenario=hitl');
    const gateCard = page.getByTestId('approval-gate-card');
    await expect(gateCard).toBeVisible();
    const gateBox = await gateCard.boundingBox();
    expect(gateBox).not.toBeNull();
    expect(Math.round(gateBox!.width)).toBe(244);
    expect(gateBox!.x).toBeGreaterThanOrEqual(0);
    expect(gateBox!.x + gateBox!.width).toBeLessThanOrEqual(390);

    for (const chromeId of [
      'mobile-top-bar',
      'mobile-stage-command-bar',
      'mobile-reset-camera',
      'command-target-squad',
      'command-target-selected',
      'mobile-open-command-btn',
      'mobile-zoom-in',
      'mobile-zoom-out',
      'mobile-dock',
    ] as const) {
      const cBox = await page.getByTestId(chromeId).boundingBox();
      expect(cBox, `${chromeId} visible at 390x844`).not.toBeNull();
      expect(
        rectsOverlap(gateBox!, cBox!),
        `approval-gate-card must not overlap ${chromeId} on 390x844`,
      ).toBe(false);
    }

    // Check Inspector sub-tab carries all 5 station dispatch buttons, then test Review Draft -> OUTPUT #9
    await expect(page.getByTestId('quick-dispatch-bar')).toHaveCount(0);

    // 2. Tap Review Draft -> opens SnapSheet to Outputs sub-tab (hiding stage approval-gate-card) -> Approve & Publish -> OUTPUT #9
    await page.getByTestId('approval-gate-review-btn').tap();
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-mobile-tab', 'agent');
    await expect(page.getByTestId('mobile-subtab-outputs')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('approval-gate-card')).toHaveCount(0);
    await expect(page.getByTestId('outputs-pending-draft-card')).toBeVisible();
    await assertMobileChromeNonOverlap(page, 'mobile 390x844 outputs review sheet');

    // Verify 5-station Inspector dispatch grid inside Mobile Agent sheet
    await page.getByTestId('mobile-subtab-inspector').tap();
    await expect(page.getByTestId('inspector-dispatch-grid')).toBeVisible();
    for (const st of ['desk', 'coffee', 'board', 'sofa', 'arcade'] as const) {
      await expect(page.getByTestId(`inspector-dispatch-${st}`)).toBeEnabled();
    }
    await page.getByTestId('mobile-subtab-outputs').tap();

    await page.getByTestId('outputs-approve-btn').tap();
    await expect(page.getByTestId('output-entry-9')).toBeVisible();
    await expect(page.getByTestId('output-destination-9')).toContainText(
      'Output Outbox (Arcade & Supply)',
    );
    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile 390x844 output #9 archived');
    await assertZeroEmojiInDom(page, 'mobile 390x844 output #9 archived');
    await assertZeroCjkInDom(page, 'mobile 390x844 output #9 archived');

    // Collapse back to Stage, toggle @Squad/@<Selected Agent> in place, then open Prompt composer
    await page.getByTestId('dock-stage').tap();
    await expect(page.getByTestId('mobile-stage-command-bar')).toBeVisible();
    const stageSquadBtn = page.getByTestId('command-target-squad');
    const stageSelectedBtn = page.getByTestId('command-target-selected');
    await expect(stageSquadBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(stageSelectedBtn).toContainText('@Ara');
    await stageSelectedBtn.tap();
    await expect(stageSelectedBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(stageSquadBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'collapsed');

    // 3. Pan & zoom camera manually, open Prompt composer, verify single-owner mounting + split popovers + layered Escape + keyboard shrink guard
    await page.getByTestId('mobile-zoom-in').tap();
    await page.evaluate(() => {
      const vp = document.getElementById('stageViewport')!;
      vp.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 31,
          pointerType: 'touch',
          clientX: 210,
          clientY: 320,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 31,
          pointerType: 'touch',
          clientX: 145,
          clientY: 265,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 31,
          pointerType: 'touch',
          clientX: 145,
          clientY: 265,
          bubbles: true,
        }),
      );
    });

    const userCustomCam = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );

    await page.getByTestId('mobile-open-command-btn').tap();
    await expect(page.getByTestId('mobile-stage-command-bar')).toHaveCount(0);
    await expect(page.getByTestId('command-bar-composer')).toHaveCount(1);
    await expect(page.getByTestId('command-target-squad')).toHaveCount(1);
    await expect(page.getByTestId('mobile-subtab-thread')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('command-target-selected')).toHaveAttribute('aria-pressed', 'true');
    expect(
      await page.getByTestId('command-prompt-input').evaluate((el) => document.activeElement === el),
    ).toBe(false);

    await page.getByTestId('command-presets-btn').tap();
    await expect(page.getByTestId('command-presets-popover')).toBeVisible();
    await assertMobileChromeNonOverlap(page, 'mobile 390x844 thread command-presets-popover open');

    await page.getByTestId('command-agent-switcher-btn').tap();
    await expect(page.getByTestId('command-presets-popover')).toHaveCount(0);
    await expect(page.getByTestId('command-agent-popover')).toBeVisible();
    await assertMobileChromeNonOverlap(page, 'mobile 390x844 thread command-agent-popover open');

    // First Escape closes ONLY popover & restores focus to switcher trigger; sheet remains half
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-agent-popover')).toHaveCount(0);
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'half');
    expect(
      await page
        .getByTestId('command-agent-switcher-btn')
        .evaluate((el) => document.activeElement === el),
    ).toBe(true);

    // Second Escape collapses the sheet back to Stage, then reopen Prompt for keyboard shrink test
    await page.keyboard.press('Escape');
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'collapsed');
    await expect(page.getByTestId('mobile-stage-command-bar')).toBeVisible();
    await page.getByTestId('mobile-open-command-btn').tap();
    await expect(page.getByTestId('mobile-subtab-thread')).toHaveAttribute('aria-selected', 'true');

    const promptInput = page.getByTestId('command-prompt-input');
    await promptInput.focus();
    await promptInput.fill('@Squad Verify keyboard camera guard');

    // Shrink visualViewport & layout height from 844px -> 500px while input is focused
    await page.setViewportSize({ width: 390, height: 500 });
    await setVisualViewport(page, {
      width: 390,
      height: 500,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')))
      .toBe('500px');

    const camDuringKeyboard = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );
    expect(camDuringKeyboard).toEqual(userCustomCam);

    // Blur input and restore keyboard height 500px -> 844px -> camera STILL stays preserved!
    await promptInput.blur();
    await page.setViewportSize({ width: 390, height: 844 });
    await setVisualViewport(page, {
      width: 390,
      height: 844,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')))
      .toBe('844px');

    const camAfterKeyboardDismiss = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );
    expect(camAfterKeyboardDismiss).toEqual(userCustomCam);
  });

  test('blends mobile body and MobileDock seamlessly with zero bottom seam and syncs single meta[name="theme-color"] across all 3 themes at 390x844 and CriOS 871x547 (vv 669x547)', async ({
    page,
  }) => {
    const themeExpectations = [
      { theme: 'cyber', metaHex: '#141126', rgb: 'rgb(20, 17, 38)' },
      { theme: 'daylight', metaHex: '#ffffff', rgb: 'rgb(255, 255, 255)' },
      { theme: 'watercolor', metaHex: '#fffcf6', rgb: 'rgb(255, 252, 246)' },
    ] as const;

    const verifyDockChinAndThemeColor = async (
      visibleW: number,
      visibleH: number,
      profileLabel: string,
    ) => {
      for (const exp of themeExpectations) {
        await page.locator(`#themeBtn-${exp.theme}`).tap();
        await expect(page.locator('body')).toHaveAttribute('data-theme', exp.theme);
        await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'mobile');

        const styles = await page.evaluate(() => {
          const bodyStyle = getComputedStyle(document.body);
          const dock = document.querySelector('[data-testid="mobile-dock"]') as HTMLElement | null;
          const topBar = document.querySelector(
            '[data-testid="mobile-top-bar"]',
          ) as HTMLElement | null;
          const dockStyle = dock ? getComputedStyle(dock) : null;
          const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
          return {
            metaCount: metas.length,
            metaContent: metas[0]?.getAttribute('content') ?? null,
            bodyBg: bodyStyle.backgroundColor,
            dockBg: dockStyle?.backgroundColor ?? null,
            dockBorderTopWidth: dockStyle?.borderTopWidth ?? null,
            dockBorderBottomWidth: dockStyle?.borderBottomWidth ?? null,
            dockBoxShadow: dockStyle?.boxShadow ?? null,
            dockScrollW: dock?.scrollWidth ?? 0,
            dockClientW: dock?.clientWidth ?? 0,
            topBarScrollW: topBar?.scrollWidth ?? 0,
            topBarClientW: topBar?.clientWidth ?? 0,
          };
        });

        expect(styles.metaCount, `single meta[name="theme-color"] (${profileLabel} ${exp.theme})`).toBe(1);
        expect(styles.metaContent).toBe(exp.metaHex);
        expect(styles.bodyBg).toBe(exp.rgb);
        expect(styles.dockBg).toBe(exp.rgb);
        expect(parseFloat(styles.dockBorderTopWidth || '0')).toBeGreaterThan(0);
        expect(styles.dockBorderBottomWidth).toBe('0px');
        expect(styles.dockBoxShadow).toBe('none');
        expect(styles.dockScrollW).toBeLessThanOrEqual(styles.dockClientW + 1);
        expect(styles.topBarScrollW).toBeLessThanOrEqual(styles.topBarClientW + 1);

        const topBarBox = await page.getByTestId('mobile-top-bar').boundingBox();
        const dockBox = await page.getByTestId('mobile-dock').boundingBox();
        expect(topBarBox).not.toBeNull();
        expect(dockBox).not.toBeNull();
        expect(topBarBox!.y + topBarBox!.height).toBeLessThanOrEqual(dockBox!.y + 1);
        expect(dockBox!.x).toBeGreaterThanOrEqual(0);
        expect(dockBox!.x + dockBox!.width).toBeLessThanOrEqual(visibleW + 1);
        expect(dockBox!.y + dockBox!.height).toBeLessThanOrEqual(visibleH + 1);

        await page.getByTestId('dock-agent').tap();
        await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'half');
        await assertMobileChromeNonOverlap(page, `${profileLabel} ${exp.theme} half sheet`);
        await page.getByTestId('dock-stage').tap();
        await expect(page.locator('#stageViewport')).toHaveAttribute(
          'data-sheet-detent',
          'collapsed',
        );

        const tabBoxes: Array<{ id: string; x: number; y: number; width: number; height: number }> = [];
        for (const tabId of [
          'dock-squads',
          'dock-build',
          'dock-stage',
          'dock-agent',
          'dock-dex',
        ] as const) {
          const box = await page.getByTestId(tabId).boundingBox();
          expect(box, `${tabId} box (${profileLabel} ${exp.theme})`).not.toBeNull();
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(visibleW + 1);
          expect(box!.y + box!.height).toBeLessThanOrEqual(visibleH + 1);
          tabBoxes.push({ id: tabId, ...box! });
        }
        for (let i = 0; i < tabBoxes.length; i++) {
          for (let j = i + 1; j < tabBoxes.length; j++) {
            const a = tabBoxes[i];
            const b = tabBoxes[j];
            const overlap =
              a.x < b.x + b.width - 1 &&
              a.x + a.width > b.x + 1 &&
              a.y < b.y + b.height - 1 &&
              a.y + a.height > b.y + 1;
            expect(overlap, `${a.id} vs ${b.id} non-overlap (${profileLabel})`).toBe(false);
          }
        }
      }
    };

    // 1. Standard 390x844 mobile viewport
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber');
    await verifyDockChinAndThemeColor(390, 844, '390x844');

    // 2. Simulated iOS Chrome (CriOS) dual-monitor portrait divergence: client 871x547, vv 669x547
    await installSimulatedWindowMetrics(page, {
      innerWidth: 669,
      innerHeight: 547,
      outerWidth: 669,
      outerHeight: 871,
      clientWidth: 871,
      clientHeight: 547,
    });
    await installSimulatedVisualViewport(page, {
      width: 669,
      height: 547,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&debugViewport=1');
    await verifyDockChinAndThemeColor(669, 547, 'CriOS 871x547 vv 669x547');
  });

  test('recovers viewport dimensions and mobile<->desktop mode on quiet pageshow, focus, visibilitychange, and orientationchange without resize events', async ({
    page,
  }) => {
    await installSimulatedWindowMetrics(page, {
      innerWidth: 669,
      innerHeight: 547,
      outerWidth: 669,
      outerHeight: 871,
      clientWidth: 871,
      clientHeight: 547,
    });
    await installSimulatedVisualViewport(page, {
      width: 669,
      height: 547,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&debugViewport=1');

    await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'mobile');
    await expect(page.getByTestId('mobile-shell')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')),
    ).toBe('547px');
    // Drain initial page.goto/pageshow 120ms/300ms settle timers before quiet-mutation checks
    await page.waitForTimeout(380);

    // 1. Quiet update 547 -> 749 (no resize event), then BFCache pageshow
    await setSimulatedWindowMetrics(page, { innerHeight: 749 });
    await setSimulatedVisualViewport(page, { width: 669, height: 749, scale: 1 }, { emitEvents: false });
    expect(
      await page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')),
    ).toBe('547px');
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')))
      .toBe('749px');
    const rootAfterPageshow = await page.locator('#root').boundingBox();
    expect(rootAfterPageshow?.height).toBe(749);

    // 2. Quiet update 749 -> 547, then focus
    await setSimulatedWindowMetrics(page, { innerHeight: 547 });
    await setSimulatedVisualViewport(page, { width: 669, height: 547, scale: 1 }, { emitEvents: false });
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')))
      .toBe('547px');
    // Drain Step 2 focus 120ms/300ms settle timers before checking hidden visibilitychange ignore
    await page.waitForTimeout(380);

    // 3. Quiet update 547 -> 749, visibilitychange while hidden (ignored) -> visible (recovers)
    await setSimulatedWindowMetrics(page, { innerHeight: 749 });
    await setSimulatedVisualViewport(page, { width: 669, height: 749, scale: 1 }, { emitEvents: false });
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(80);
    expect(
      await page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')),
    ).toBe('547px');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')))
      .toBe('749px');

    // 4. Quiet update 749 -> 547, then orientationchange
    await setSimulatedWindowMetrics(page, { innerHeight: 547 });
    await setSimulatedVisualViewport(page, { width: 669, height: 547, scale: 1 }, { emitEvents: false });
    await page.evaluate(() => {
      window.dispatchEvent(new Event('orientationchange'));
    });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')))
      .toBe('547px');
    // Drain Step 4 orientationchange 120ms/300ms settle timers before quiet desktop crossing
    await page.waitForTimeout(380);

    // 5. Bidirectional quiet crossing: mobile (669x547) -> desktop (1280x800) via focus -> mobile (669x547) via pageshow
    await setSimulatedWindowMetrics(page, {
      innerWidth: 1280,
      innerHeight: 800,
      clientWidth: 1280,
      clientHeight: 800,
    });
    await setSimulatedVisualViewport(
      page,
      { width: 1280, height: 800, scale: 1 },
      { emitEvents: false },
    );
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'desktop');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-width')))
      .toBe('1280px');
    expect(
      await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    ).toBe('rgb(230, 232, 236)');

    await setSimulatedWindowMetrics(page, {
      innerWidth: 669,
      innerHeight: 547,
      clientWidth: 871,
      clientHeight: 547,
    });
    await setSimulatedVisualViewport(
      page,
      { width: 669, height: 547, scale: 1 },
      { emitEvents: false },
    );
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'mobile');
    await expect(page.getByTestId('mobile-shell')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-width')))
      .toBe('669px');
    expect(
      await page.evaluate(() => {
        const dock = document.querySelector('[data-testid="mobile-dock"]') as HTMLElement | null;
        return dock
          ? getComputedStyle(document.body).backgroundColor === getComputedStyle(dock).backgroundColor
          : false;
      }),
    ).toBe(true);
  });

  test('reaches all dynamically discovered Factory Sprint Replays inside mobile CommandBarComposer and executes Issue #5 replay to OUTPUT #9', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const expectedScenarioTestIds = discoverExpectedScenarioOptionTestIds();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?preset=mega');

    await page.getByTestId('mobile-open-command-btn').tap();
    await expect(page.getByTestId('mobile-subtab-thread')).toHaveAttribute('aria-selected', 'true');

    await page.getByTestId('command-presets-btn').tap();
    const popover = page.getByTestId('command-presets-popover');
    await expect(popover).toBeVisible();
    await expect(popover.locator('[data-testid^="mention-option-"]')).toHaveCount(0);
    await assertMobileChromeNonOverlap(page, 'mobile 390x844 dynamic replay popover open');

    const metrics = await popover.evaluate((el) => ({
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
    }));
    expect(metrics.clientHeight).toBeLessThanOrEqual(302);
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);

    const renderedIds = await popover
      .locator('[data-testid^="scenario-option-"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
    expect(renderedIds).toEqual(expectedScenarioTestIds);

    const lastOption = popover.getByTestId(
      expectedScenarioTestIds[expectedScenarioTestIds.length - 1],
    );
    await lastOption.scrollIntoViewIfNeeded();
    await expect(lastOption).toBeVisible();

    const issue5Btn = page.getByTestId('scenario-option-factory_issue_5');
    await issue5Btn.scrollIntoViewIfNeeded();
    await issue5Btn.tap();

    await expect(page.getByTestId('workflow-thread-status-badge')).toContainText('Needs You', {
      timeout: 15_000,
    });
    const threadPanel = page.getByTestId('workflow-thread-panel');
    await expect(threadPanel.locator('[data-verdict="REVISE"]')).toHaveCount(1);
    await expect(threadPanel.locator('[data-verdict="PASS"]')).toHaveCount(1);
    await expect(threadPanel).toContainText('PR #26');

    await page.getByTestId('mobile-subtab-outputs').tap();
    await expect(page.getByTestId('outputs-pending-draft-card')).toBeVisible();
    await page.getByTestId('outputs-approve-btn').tap();

    const out9 = page.getByTestId('output-entry-9');
    await expect(out9).toBeVisible({ timeout: 10_000 });
    await expect(out9).toContainText('PR #26');
    await expect(out9).toContainText('0010-issue-5-step3-runtime-and-hitl-loop.md');

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile 390x844 issue #5 archived');
    await assertZeroEmojiInDom(page, 'mobile 390x844 issue #5 archived');
    await assertZeroCjkInDom(page, 'mobile 390x844 issue #5 archived');
    expect(errors).toEqual([]);
  });

  test('verifies Parallel Thread concurrency, sheet collapse/restore on Replay, and 669x547 simulated WKWebView Replay + Interrupt Jump', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. 390x844 Parallel Concurrency (?scenario=parallel&panel=thread&tab=agent&detent=half) -> Thread Replay collapses sheet & Return to Live restores it
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&scenario=parallel&panel=thread&tab=agent&detent=half');

    const viewport = page.locator('#stageViewport');
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'agent');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');

    const activeDeck = page.getByTestId('thread-active-now-deck');
    await expect(activeDeck).toBeVisible();
    await expect(activeDeck).toContainText('ACTIVE NOW · 3 PARALLEL AGENTS · 1x LIVE');

    const historySection = page.getByLabel('Workflow history');
    await expect(historySection).toBeVisible();
    const deckBox = await activeDeck.boundingBox();
    const historyBox = await historySection.boundingBox();
    expect(deckBox).not.toBeNull();
    expect(historyBox).not.toBeNull();
    expect(deckBox!.y + deckBox!.height).toBeLessThanOrEqual(historyBox!.y + 2);

    for (const agentId of ['kai', 'zoe', 'remi'] as const) {
      await expect(page.getByTestId(`active-now-row-${agentId}`)).toBeVisible();
    }

    // Touch tap focuses active agent in Live
    await page.getByTestId('active-now-row-remi').tap();
    await expect(page.getByTestId('command-target-selected')).toContainText('@Remi');

    // Start Replay from a settled Thread card -> opens half Timeline split-sheet, MobileDock stays intact
    const firstReplayBtn = page.locator('[data-testid^="thread-card-activate-"]').first();
    await expect(firstReplayBtn).toBeVisible();
    await firstReplayBtn.tap();

    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');
    await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
    await expect(page.getByTestId('stage-replay-pill')).toHaveCount(0);
    await expect(page.getByTestId('mobile-dock')).toBeVisible();
    await assertMobileReplayChromeNonOverlap(page, 'mobile 390x844 thread replay half split-sheet');

    // Tap Return to Live -> restores prior Agent sheet tab/detent cleanly
    await page.getByTestId('stage-replay-return-live').tap();
    await expect(page.getByTestId('stage-replay-return-live')).toHaveCount(0);
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'agent');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');
    await expect(page.getByTestId('mobile-subtab-thread')).toHaveAttribute('aria-selected', 'true');

    // 2. Simulated 669x547 WKWebView Replay + Interrupt Banner + Debug Pill (?scenario=hitl&replay=1&debugViewport=1)
    await installSimulatedVisualViewport(page, { width: 669, height: 547, scale: 1 });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&scenario=hitl&replay=1&debugViewport=1');

    await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'mobile');
    await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
    await expect(page.getByTestId('snap-sheet')).toHaveAttribute('data-sheet-side', 'bottom');
    await expect(page.getByTestId('stage-replay-jump-gate')).toBeVisible();
    await expect(page.getByTestId('stage-replay-jump-gate')).toContainText('Needs Approval');
    await expect(page.getByTestId('approval-gate-card')).toHaveCount(0);
    await expect(page.getByTestId('viewport-debug-pill')).toBeVisible();

    await assertMobileReplayChromeNonOverlap(page, 'wkwebview 669x547 ?scenario=hitl&replay=1&debugViewport=1');

    // Tap Jump to Live -> exits Replay and opens pending draft review route without approving gate
    await page.getByTestId('stage-replay-jump-gate').tap();
    await expect(page.getByTestId('stage-replay-jump-gate')).toHaveCount(0);
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'agent');
    await expect(page.getByTestId('mobile-subtab-outputs')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('outputs-pending-draft-card')).toBeVisible();
    await assertMobileChromeNonOverlap(page, 'wkwebview 669x547 after interrupt Jump to Live');

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile Issue #31 full pass');
    await assertZeroEmojiInDom(page, 'mobile Issue #31 full pass');
    await assertZeroCjkInDom(page, 'mobile Issue #31 full pass');
    expect(errors).toEqual([]);
  });

  test('Issue #41 Mobile & WKWebView: bound Thread selector, 1-click settled card player, mode controls & Option 1A confirmation non-overlap across 390x844 and 669x547', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. 390x844 Mobile bound Thread + Thread selector + 1-click settled card player
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      './?freeze=1&clock=09:42&theme=daylight&thread=factory-14&panel=thread&tab=agent&detent=half',
    );

    const viewport = page.locator('#stageViewport');
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'agent');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');
    await expect(page.getByTestId('squad-thread-select')).toBeVisible();
    await expect(page.getByTestId('stage-agent-zoe')).toHaveCount(1);

    await page.getByTestId('squad-thread-select').selectOption('factory-23');
    await expect(page.getByTestId('stage-agent-zoe')).toHaveCount(0);

    await page.getByTestId('squad-thread-select').selectOption('factory-14');
    const firstCard = page.locator('[data-testid^="thread-card-activate-"]').first();
    await expect(firstCard).toBeVisible();
    await firstCard.tap();

    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');
    await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
    await expect(page.getByTestId('stage-replay-mode-flow')).toHaveAttribute('aria-pressed', 'true');
    await assertMobileReplayChromeNonOverlap(page, 'mobile 390x844 factory-14 1-click flow');
    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile 390x844 factory-14 replay');

    // Toggle Thread subview -> "Playing Chronologically ^" & mode controls accessible
    await page.getByTestId('timeline-thread-toggle').tap();
    await expect(page.getByTestId('thread-playing-chronologically-badge')).toBeVisible();
    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile 390x844 thread open during flow');

    // 2. Simulated 669x547 WKWebView divergence during factory-14 continuous replay
    await installSimulatedVisualViewport(page, { width: 669, height: 547, scale: 1 });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto(
      './?freeze=1&clock=09:42&theme=daylight&thread=factory-14&panel=thread&replay=1&debugViewport=1',
    );

    await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'mobile');
    await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
    await expect(page.getByTestId('stage-replay-prev-btn')).toBeVisible();
    await expect(page.getByTestId('stage-replay-next-btn')).toBeVisible();
    await expect(page.getByTestId('viewport-debug-pill')).toBeVisible();
    await assertMobileReplayChromeNonOverlap(page, 'wkwebview 669x547 factory-14 replay');
    await assertNoHorizontalOverflowAndUniqueIds(page, 'wkwebview 669x547 factory-14 replay');
    await assertZeroEmojiInDom(page, 'mobile Issue #41 full pass');
    await assertZeroCjkInDom(page, 'mobile Issue #41 full pass');
    expect(errors).toEqual([]);
  });

  test('Issue #41 Revision 1 Mobile negative regressions: cross-context Gate suppression, stage/composer lock & BackgroundGateChip recovery', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=hitl');

    await expect(page.getByTestId('approval-gate-card')).toBeVisible();
    await expect(page.getByTestId('stage-agent-luna')).toHaveCount(0);

    // Switch to NAS Factory recorded view -> confirm Option 1A view-only switch
    await page.getByTestId('dock-squads').tap();
    await page.getByTestId('squad-card-factory').tap();
    await page.getByTestId('squad-switch-confirm-btn').tap();

    // Close sheet back to Stage and confirm Gate suppression, BackgroundGateChip & locked stage command bar
    await page.getByTestId('sheet-close-btn').tap();
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'collapsed');
    await expect(page.getByTestId('approval-gate-card')).toHaveCount(0);
    await expect(page.getByTestId('background-gate-chip')).toBeVisible();
    await expect(page.getByTestId('stage-agent-zoe')).toHaveCount(1);
    await expect(page.getByTestId('command-target-squad')).toBeDisabled();
    await expect(page.getByTestId('command-target-selected')).toBeDisabled();
    await expect(page.getByTestId('mobile-open-command-btn')).toBeDisabled();

    // Open Agent sheet -> composer locked in Thread tab & Gate suppressed in Outputs tab
    await page.getByTestId('dock-agent').tap();
    await page.getByTestId('mobile-subtab-thread').tap();
    await expect(page.getByTestId('command-bar-composer')).toHaveAttribute('data-locked', 'true');
    await expect(page.getByTestId('command-prompt-input')).toBeDisabled();
    await expect(page.getByTestId('command-presets-btn')).toBeDisabled();
    await expect(page.getByTestId('command-submit-btn')).toBeDisabled();

    await page.getByTestId('mobile-subtab-outputs').tap();
    await expect(page.getByTestId('outputs-pending-draft-card')).toHaveCount(0);
    await expect(page.getByTestId('outputs-approve-btn')).toHaveCount(0);
    await expect(page.getByTestId('output-request-revisions-btn')).toHaveCount(0);

    // Collapse sheet -> tap BackgroundGateChip -> returns directly to live 'mkt' Outputs Gate sheet
    await page.getByTestId('sheet-close-btn').tap();
    await page.getByTestId('background-gate-chip').tap();
    await expect(page.getByTestId('background-gate-chip')).toHaveCount(0);
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'half');
    await expect(page.getByTestId('outputs-pending-draft-card')).toBeVisible();
    await expect(page.getByTestId('outputs-approve-btn')).toBeVisible();

    // Closing the sheet reveals the floating approval-gate-card on stage; approving via Outputs resolves Gate cleanly
    await page.getByTestId('sheet-close-btn').tap();
    await expect(page.getByTestId('approval-gate-card')).toBeVisible();

    await page.getByTestId('dock-agent').tap();
    await page.getByTestId('mobile-subtab-outputs').tap();
    await expect(page.getByTestId('outputs-approve-btn')).toBeVisible();
    await page.getByTestId('outputs-approve-btn').tap();
    await expect(page.getByTestId('outputs-pending-draft-card')).toHaveCount(0);

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile Issue #41 Revision 1');
    await assertZeroEmojiInDom(page, 'mobile Issue #41 Revision 1');
    await assertZeroCjkInDom(page, 'mobile Issue #41 Revision 1');
    expect(errors).toEqual([]);
  });

  test('Issue #41 Revision 2 Mobile empty-Squad isolation: active/completed mkt and factory-14 leak zero Thread/Output cards into ops/dev and restore cleanly on return', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=hitl');

    // 1. Active live Gate -> switch to empty 'ops' renders empty Thread & Outputs
    await page.getByTestId('dock-squads').tap();
    await page.getByTestId('squad-card-ops').tap();
    await page.getByTestId('squad-switch-confirm-btn').tap();

    await page.getByTestId('dock-agent').tap();
    await page.getByTestId('mobile-subtab-thread').tap();
    await expect(page.getByTestId('workflow-thread-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="thread-entry-"]')).toHaveCount(0);

    await page.getByTestId('mobile-subtab-outputs').tap();
    await expect(page.getByTestId('workflow-outputs-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="output-entry-"]')).toHaveCount(0);

    // 2. Collapse & tap BackgroundGateChip -> approve -> idle switch to empty 'dev' isolates panels -> restore 'mkt'
    await page.getByTestId('sheet-close-btn').tap();
    await page.getByTestId('background-gate-chip').tap();
    await expect(page.getByTestId('outputs-approve-btn')).toBeVisible();
    await expect(page.getByTestId('output-entry-8')).toBeVisible();
    await page.getByTestId('outputs-approve-btn').tap();
    await expect(page.getByTestId('output-entry-9')).toBeVisible();

    await page.getByTestId('dock-squads').tap();
    await page.getByTestId('squad-card-dev').tap();
    await page.getByTestId('dock-agent').tap();
    await page.getByTestId('mobile-subtab-thread').tap();
    await expect(page.getByTestId('workflow-thread-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="thread-entry-"]')).toHaveCount(0);
    await page.getByTestId('mobile-subtab-outputs').tap();
    await expect(page.getByTestId('workflow-outputs-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="output-entry-"]')).toHaveCount(0);

    await page.getByTestId('dock-squads').tap();
    await page.getByTestId('squad-card-mkt').tap();
    await page.getByTestId('dock-agent').tap();
    await page.getByTestId('mobile-subtab-outputs').tap();
    await expect(page.getByTestId('output-entry-9')).toBeVisible();
    await expect(page.getByTestId('output-entry-8')).toBeVisible();
    await page.getByTestId('mobile-subtab-thread').tap();
    await expect(page.locator('[data-testid^="thread-entry-"]').first()).toBeVisible();

    // 3. Recorded factory-14 -> empty 'ops' renders empty Thread & Outputs
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&panel=thread');
    await page.getByTestId('dock-squads').tap();
    await page.getByTestId('squad-card-ops').tap();
    await page.getByTestId('dock-agent').tap();
    await page.getByTestId('mobile-subtab-thread').tap();
    await expect(page.getByTestId('workflow-thread-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="thread-entry-"]')).toHaveCount(0);
    await page.getByTestId('mobile-subtab-outputs').tap();
    await expect(page.getByTestId('workflow-outputs-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="output-entry-"]')).toHaveCount(0);

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile Issue #41 Revision 2');
    await assertZeroEmojiInDom(page, 'mobile Issue #41 Revision 2');
    await assertZeroCjkInDom(page, 'mobile Issue #41 Revision 2');
    expect(errors).toEqual([]);
  });

  test('Issue #46 Mobile Split-Sheet & Gate 1 Landscape <480 Side-Sheet across 390x844, 844x390 & simulated 669x547 WKWebView', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. 390x844 Portrait: half default entry, Logs -> full (86%), peek (118px), collapsed (44px reopen), pan-x isolation, two-tap, bookmark restore
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');

    const viewport = page.locator('#stageViewport');
    const sheet = page.getByTestId('snap-sheet');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');
    await expect(sheet).toHaveAttribute('data-sheet-side', 'bottom');
    await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
    await expect(page.getByTestId('stage-replay-pill')).toHaveCount(0);

    // Ensure Logs (N) -> button is unclipped inside 390px before jumping half -> full (86%)
    const halfLogsBtn = page.getByTestId('mobile-timeline-open-logs-btn');
    const halfLogsBox = await halfLogsBtn.boundingBox();
    expect(halfLogsBox).not.toBeNull();
    expect(halfLogsBox!.x + halfLogsBox!.width).toBeLessThanOrEqual(388);
    await halfLogsBtn.tap();
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'full');
    await expect(page.getByTestId('block-log-panel')).toBeVisible();
    const fullBox = await sheet.boundingBox();
    expect(fullBox!.height).toBeGreaterThan(560);
    await assertMobileReplayChromeNonOverlap(page, 'mobile 390x844 Issue #46 full + Logs');

    // Horizontal pan-x inside timeline scroller must not change detent
    const scroller = page.getByTestId('timeline-track-scroller');
    await page.getByTestId('timeline-zoom-4x').tap();
    const scBox = await scroller.boundingBox();
    expect(scBox).not.toBeNull();
    await page.mouse.move(scBox!.x + scBox!.width * 0.7, scBox!.y + scBox!.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(scBox!.x + scBox!.width * 0.2, scBox!.y + scBox!.height * 0.5);
    await page.mouse.up();
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'full');

    // Collapse to 44px bar -> mobile-reopen-timeline-btn restores split-sheet; Return to Live restores entry bookmark
    await page.getByTestId('sheet-close-btn').tap();
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'collapsed');
    await expect(page.getByTestId('mobile-reopen-timeline-btn')).toBeVisible();
    await expect(page.getByTestId('stage-replay-toggle')).toBeVisible();
    await page.getByTestId('mobile-reopen-timeline-btn').tap();
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');

    // Bookmark restore test from Build / collapsed stage
    await page.getByTestId('stage-replay-return-live').tap();
    await page.getByTestId('dock-build').tap();
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'build');
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&tab=build&detent=half&panel=thread');
    await page.getByTestId('stage-timeline-deck').waitFor({ state: 'detached' }).catch(() => {});
    await page.getByTestId('dock-build').tap();
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'build');

    // 2. 844x390 Short Landscape: Right-Side 52% Sheet & left camera framing shift
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('mobile-shell')).toHaveAttribute('data-mobile-orientation', 'landscape');
    await expect(sheet).toHaveAttribute('data-sheet-side', 'right');
    const sheetRightBox = await sheet.boundingBox();
    expect(sheetRightBox).not.toBeNull();
    expect(sheetRightBox!.x).toBeGreaterThanOrEqual(844 * 0.44);
    expect(sheetRightBox!.x + sheetRightBox!.width).toBeGreaterThanOrEqual(843);
    expect(sheetRightBox!.width / 844).toBeGreaterThan(0.45);
    expect(sheetRightBox!.width / 844).toBeLessThan(0.58);
    await assertMobileReplayChromeNonOverlap(page, 'mobile 844x390 landscape right 52% sheet');

    // 3. Simulated 669x547 WKWebView (Gate 1 e1375) keeps Bottom Split-Sheet, transitions 479<->480 cleanly & preserves state on quiet-resume
    await installSimulatedVisualViewport(page, { width: 669, height: 547, scale: 1 });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(sheet).toHaveAttribute('data-sheet-side', 'bottom');
    await assertMobileReplayChromeNonOverlap(page, 'wkwebview 669x547 bottom split-sheet');

    // Boundary probe: 479px visible height pivots to Right 52% Sheet; 480px returns to Bottom Split-Sheet preserving playhead cursor
    const playheadBeforeBoundary = await page.getByTestId('timeline-playhead').getAttribute('data-playhead-sim-ms');
    await setSimulatedVisualViewport(page, { width: 844, height: 479 });
    await expect(sheet).toHaveAttribute('data-sheet-side', 'right');
    await setSimulatedVisualViewport(page, { width: 844, height: 480 });
    await expect(sheet).toHaveAttribute('data-sheet-side', 'bottom');
    await setSimulatedVisualViewport(page, { width: 669, height: 547 });
    await expect(sheet).toHaveAttribute('data-sheet-side', 'bottom');
    await expect
      .poll(async () =>
        page.evaluate(() => Math.round(document.getElementById('root')!.getBoundingClientRect().width)),
      )
      .toBeLessThanOrEqual(670);
    expect(await page.getByTestId('timeline-playhead').getAttribute('data-playhead-sim-ms')).toBe(
      playheadBeforeBoundary,
    );

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile Issue #46 full pass');
    await assertZeroEmojiInDom(page, 'mobile Issue #46 full pass');
    await assertZeroCjkInDom(page, 'mobile Issue #46 full pass');
    expect(errors).toEqual([]);
  });

  test('Issue #46 Rev 1 Mobile Touch Two-Stage Tap & Multi-Clip Same-Lane Hit-Targets at 390x844', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');

    const viewport = page.locator('#stageViewport');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'half');
    await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();

    const assertClipCentersHitOwnButton = async (blockIds: readonly string[], label: string) => {
      const results = await page.evaluate((ids) => {
        const scroller = document.querySelector('[data-testid="timeline-track-scroller"]');
        if (!scroller) return { missingScroller: true, items: [] };
        const scRect = scroller.getBoundingClientRect();
        const items = ids.map((id) => {
          const btn = document.querySelector(`[data-testid="timeline-clip-${id}"]`);
          if (!btn) return { id, missing: true, visible: false, sameButton: false, hitClass: '' };
          const r = btn.getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const visible =
            r.width > 0 &&
            r.height > 0 &&
            cx >= scRect.left &&
            cx <= scRect.right &&
            cy >= scRect.top &&
            cy <= scRect.bottom;
          const hit = visible ? document.elementFromPoint(cx, cy) : null;
          return {
            id,
            missing: false,
            visible,
            sameButton: hit?.closest('button') === btn,
            hitClass: hit instanceof HTMLElement ? hit.className : '',
            isSlotInterceptor: Boolean(hit?.classList?.contains('timeline-deck__clip-slot')),
          };
        });
        return { missingScroller: false, items };
      }, blockIds);

      expect(results.missingScroller, label).toBe(false);
      for (const item of results.items) {
        expect(item.missing, `${item.id} exists (${label})`).toBe(false);
        expect(item.visible, `${item.id} visible in scroller (${label})`).toBe(true);
        expect(item.isSlotInterceptor, `${item.id} not intercepted by .timeline-deck__clip-slot (${label})`).toBe(
          false,
        );
        expect(
          item.sameButton,
          `${item.id} center elementFromPoint resolves to own clip button (got "${item.hitClass}", ${label})`,
        ).toBe(true);
      }
    };

    // Collapsed tracks omit laneIndex > 0 secondary frames and render overlap pulse strips on laneIndex === 0
    for (const hiddenSecondaryId of ['factory-14-02', 'factory-14-05', 'factory-14-08'] as const) {
      await expect(page.getByTestId(`timeline-clip-${hiddenSecondaryId}`)).toHaveCount(0);
    }

    const visibleCollapsedAraClips = [
      'factory-14-01',
      'factory-14-04',
      'factory-14-09',
    ] as const;
    const expandedAraLaneClips = [
      'factory-14-01',
      'factory-14-02',
      'factory-14-04',
      'factory-14-05',
      'factory-14-08',
      'factory-14-09',
    ] as const;
    const allCollapsedVisibleClips = [
      ...visibleCollapsedAraClips,
      'factory-14-03',
      'factory-14-06',
      'factory-14-07',
      'factory-14-10',
      'factory-14-11',
    ] as const;

    // Collapsed lane hit targets across visible first-lane Ara clips + cross-lane clips
    await assertClipCentersHitOwnButton(allCollapsedVisibleClips, '390x844 collapsed lanes');

    // Expand Ara sub-lanes (x2) and verify all 6 Ara sub-lane clips remain directly hittable
    await page.getByTestId('timeline-rail-expand-ara').tap();
    await assertClipCentersHitOwnButton(expandedAraLaneClips, '390x844 expanded ara sub-lanes');
    await page.getByTestId('timeline-rail-expand-ara').tap();
    await expect(page.getByTestId('timeline-clip-factory-14-02')).toHaveCount(0);

    // Rev 2 mounts in whole-thread Role log scope (0 clips drilled): Tap 1 previews clip01, Tap 2 selects it
    const playhead = page.getByTestId('timeline-playhead');
    const clip01 = page.getByTestId('timeline-clip-factory-14-01');
    const clip03 = page.getByTestId('timeline-clip-factory-14-03');
    const clip04 = page.getByTestId('timeline-clip-factory-14-04');

    await expect(clip01).toHaveAttribute('data-selected', 'false');
    await expect(clip03).toHaveAttribute('data-previewed', 'false');
    await expect(clip03).toHaveAttribute('data-selected', 'false');

    const bootPlayhead = await playhead.getAttribute('data-playhead-sim-ms');
    await clip01.tap();
    await expect(clip01).toHaveAttribute('data-previewed', 'true');
    await expect(clip01).toHaveAttribute('data-selected', 'false');
    await expect(playhead).toHaveAttribute('data-playhead-sim-ms', bootPlayhead!);

    await clip01.tap();
    await expect(clip01).toHaveAttribute('data-selected', 'true');
    const initialPlayhead = await playhead.getAttribute('data-playhead-sim-ms');

    // Tap 1 on factory-14-03: preview only, selection & playhead must stay unchanged
    await clip03.tap();
    await expect(clip03).toHaveAttribute('data-previewed', 'true');
    await expect(clip03).toHaveAttribute('data-selected', 'false');
    await expect(clip01).toHaveAttribute('data-selected', 'true');
    await expect(playhead).toHaveAttribute('data-playhead-sim-ms', initialPlayhead!);

    // Tap 2 on factory-14-03: commit selection and advance playhead
    await clip03.tap();
    await expect(clip03).toHaveAttribute('data-selected', 'true');
    const playheadAt03 = await playhead.getAttribute('data-playhead-sim-ms');
    expect(playheadAt03).not.toBe(initialPlayhead);
    await expect(clip01).toHaveAttribute('data-selected', 'false');
    await expect(clip01).toHaveAttribute('data-previewed', 'false');

    // Early first-lane clip factory-14-01 now unselected: Tap 1 previews, Tap 2 commits back
    await clip01.tap();
    await expect(clip01).toHaveAttribute('data-previewed', 'true');
    await expect(clip01).toHaveAttribute('data-selected', 'false');
    await expect(clip03).toHaveAttribute('data-selected', 'true');
    await expect(playhead).toHaveAttribute('data-playhead-sim-ms', playheadAt03!);

    await clip01.tap();
    await expect(clip01).toHaveAttribute('data-selected', 'true');
    const playheadAt01 = await playhead.getAttribute('data-playhead-sim-ms');
    expect(playheadAt01).not.toBe(playheadAt03);

    // Cross-clip Tap 1 from factory-14-04 -> factory-14-03 previews each target without committing until Tap 2
    await clip04.tap();
    await expect(clip04).toHaveAttribute('data-previewed', 'true');
    await expect(clip04).toHaveAttribute('data-selected', 'false');
    await expect(clip01).toHaveAttribute('data-selected', 'true');
    await expect(playhead).toHaveAttribute('data-playhead-sim-ms', playheadAt01!);

    await clip03.tap();
    await expect(clip03).toHaveAttribute('data-previewed', 'true');
    await expect(clip03).toHaveAttribute('data-selected', 'false');
    await expect(clip04).toHaveAttribute('data-previewed', 'false');
    await expect(clip01).toHaveAttribute('data-selected', 'true');
    await expect(playhead).toHaveAttribute('data-playhead-sim-ms', playheadAt01!);

    await clip03.tap();
    await expect(clip03).toHaveAttribute('data-selected', 'true');
    await expect(playhead).toHaveAttribute('data-playhead-sim-ms', playheadAt03!);

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile Issue #46 Rev 1 tap & hit targets');
    await assertZeroEmojiInDom(page, 'mobile Issue #46 Rev 1 tap & hit targets');
    await assertZeroCjkInDom(page, 'mobile Issue #46 Rev 1 tap & hit targets');
    expect(errors).toEqual([]);
  });

  test('Stage 2 Phase B Rev 2 Mobile: Touch Stealth Idle Fold, WKWebView #root clamp, whole-row Role logs & <480 landscape sheet', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const verifyStealthFoldTouchAtViewport = async (
      label: string,
      boundsMinLeft: number,
      boundsMaxRight: number,
      boundsMinTop: number,
      boundsMaxBottom: number,
    ) => {
      const hud = page.getByTestId('timeline-idle-fold-hud');
      await expect(hud).toHaveAttribute('data-visible', 'false');

      const visibleFold = await page.evaluate(() => {
        const deck = document.querySelector<HTMLElement>('[data-testid="stage-timeline-deck"]');
        const scroller = document.querySelector<HTMLElement>('[data-testid="timeline-track-scroller"]');
        if (!deck || !scroller) return null;
        const seams = Array.from(
          deck.querySelectorAll<HTMLElement>('[data-fold-variant="seam"]'),
        );
        const firstSeam = seams[0];
        if (!firstSeam) return null;
        const scRect0 = scroller.getBoundingClientRect();
        const seamRect0 = firstSeam.getBoundingClientRect();
        const targetScrollLeft = Math.max(
          0,
          scroller.scrollLeft + (seamRect0.left - scRect0.left) - scRect0.width / 2 + seamRect0.width / 2,
        );
        scroller.scrollLeft = targetScrollLeft;
        const scRect = scroller.getBoundingClientRect();
        const r = firstSeam.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        if (!(r.width > 0 && cx >= scRect.left + 4 && cx <= scRect.right - 4)) {
          return null;
        }
        const fid = firstSeam.getAttribute('data-fold-group-id') ?? '';
        return { fid };
      });
      expect(visibleFold, `Visible fold seam (${label})`).not.toBeNull();

      const seamBtn = page.getByTestId(`timeline-idle-fold-${visibleFold!.fid}`);
      const rulerFoldBtn = page.getByTestId(`timeline-idle-fold-ruler-${visibleFold!.fid}`);

      await seamBtn.tap();
      await expect(hud).toHaveAttribute('data-visible', 'true');
      await expect(hud).toBeVisible();

      const boxes = await page.evaluate(() => {
        const root = document.getElementById('root')?.getBoundingClientRect();
        const deck = document
          .querySelector<HTMLElement>('[data-testid="stage-timeline-deck"]')
          ?.getBoundingClientRect();
        const h = document
          .querySelector<HTMLElement>('[data-testid="timeline-idle-fold-hud"]')
          ?.getBoundingClientRect();
        return { root, deck, h };
      });
      expect(boxes.h!.left, `${label} HUD left inside root`).toBeGreaterThanOrEqual(boxes.root!.left - 1);
      expect(boxes.h!.right, `${label} HUD right inside root`).toBeLessThanOrEqual(boxes.root!.right + 1);
      expect(boxes.h!.top, `${label} HUD top inside root`).toBeGreaterThanOrEqual(boxes.root!.top - 1);
      expect(boxes.h!.bottom, `${label} HUD bottom inside root`).toBeLessThanOrEqual(boxes.root!.bottom + 1);
      expect(boxes.h!.left, `${label} HUD left >= vv`).toBeGreaterThanOrEqual(boundsMinLeft - 1);
      expect(boxes.h!.right, `${label} HUD right <= vv`).toBeLessThanOrEqual(boundsMaxRight + 1);
      expect(boxes.h!.top, `${label} HUD top >= vv`).toBeGreaterThanOrEqual(boundsMinTop - 1);
      expect(boxes.h!.bottom, `${label} HUD bottom <= vv`).toBeLessThanOrEqual(boundsMaxBottom + 1);

      // Tapping ruler fold does not scrub playhead and dismisses pinned HUD
      const playhead = page.getByTestId('timeline-playhead');
      const playheadMs0 = await playhead.getAttribute('data-playhead-sim-ms');
      await rulerFoldBtn.tap();
      await expect(hud).toHaveAttribute('data-visible', 'false');
      await expect(playhead).toHaveAttribute('data-playhead-sim-ms', playheadMs0!);

      // Second tap on ruler fold reveals without scrubbing, then tapping a clip dismisses HUD
      await rulerFoldBtn.tap();
      await expect(hud).toHaveAttribute('data-visible', 'true');
      await expect(playhead).toHaveAttribute('data-playhead-sim-ms', playheadMs0!);

      await page.getByTestId('timeline-clip-factory-14-03').tap();
      await expect(hud).toHaveAttribute('data-visible', 'false');
    };

    // 1. 390x844 Portrait: Stealth Fold tap + Whole-Row Role Logs across half -> full + clip drill + back-to-role
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
    await expect(page.getByTestId('timeline-rail-row-ara')).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('timeline-lane-ara')).toHaveAttribute('data-selected', 'true');

    await verifyStealthFoldTouchAtViewport('390x844 half', 0, 390, 0, 844);

    // Clear preview selection by tapping Kai rail, then open Logs (half -> full)
    await page.getByTestId('timeline-rail-select-kai').tap();
    await expect(page.getByTestId('timeline-rail-row-kai')).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('timeline-lane-kai')).toHaveAttribute('data-selected', 'true');

    await page.getByTestId('mobile-timeline-open-logs-btn').tap();
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'full');
    await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'role');
    await expect(page.getByTestId('block-log-panel')).toContainText('Kai');

    // Two-stage tap clip factory-14-01 -> clip scope -> 1-tap back-to-role
    await page.getByTestId('timeline-clip-factory-14-01').tap();
    await page.getByTestId('timeline-clip-factory-14-01').tap();
    await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'clip');
    await expect(page.getByTestId('block-log-back-to-role')).toBeVisible();
    await page.getByTestId('block-log-back-to-role').tap();
    await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'role');
    await expect(page.getByTestId('block-log-panel')).toContainText('Ara');
    await assertMobileReplayChromeNonOverlap(page, 'mobile 390x844 Rev 2 Role logs full');

    // 2. Landscape 844x390 (<480px) right 52% split-sheet
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('./?freeze=1&clock=09:42&theme=watercolor&thread=factory-14&replay=1');
    const sheet = page.getByTestId('snap-sheet');
    await expect(sheet).toHaveAttribute('data-sheet-side', 'right');
    await expect(page.getByTestId('timeline-rail-row-ara')).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('timeline-links-focus')).toHaveAttribute('data-active', 'true');
    await assertMobileReplayChromeNonOverlap(page, 'mobile 844x390 Rev 2 landscape sheet');

    // 3. Simulated 669x547 WKWebView with visualViewport offsets (offsetLeft=24, offsetTop=12)
    await installSimulatedVisualViewport(page, {
      width: 669,
      height: 547,
      offsetLeft: 24,
      offsetTop: 12,
      scale: 1,
    });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
    await verifyStealthFoldTouchAtViewport('wkwebview 669x547 (+24,+12)', 24, 24 + 669, 12, 12 + 547);

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile Issue #46 Rev 2');
    await assertZeroEmojiInDom(page, 'mobile Issue #46 Rev 2');
    await assertZeroCjkInDom(page, 'mobile Issue #46 Rev 2');
    expect(errors).toEqual([]);
  });

  test('Stage 2 Phase B Rev 3 Mobile: Multi-Row Sub-Toolbar Wrapping & Zero Playhead Overshoot across mobile_half, mobile_full, 844x390 & WKWebView', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const assertMobileToolbarContainment = async (label: string, expectOpenLogsBtn: boolean) => {
      const report = await page.evaluate((withOpenLogs) => {
        const toolbar = document.querySelector<HTMLElement>('[data-testid="timeline-toolbar"]');
        if (!toolbar) return { missing: true as const };
        const bar = toolbar.getBoundingClientRect();
        const ids = [
          'timeline-zoom-fit',
          'timeline-zoom-2x',
          'timeline-zoom-4x',
          'timeline-links-off',
          'timeline-links-focus',
          'timeline-links-all',
          'stage-replay-mode-flow',
          'stage-replay-mode-single',
          'stage-replay-mode-loop',
          'timeline-thread-toggle',
        ];
        if (withOpenLogs) {
          ids.push('mobile-timeline-open-logs-btn');
        }
        const controls = ids.map((id) => {
          const btn = toolbar.querySelector<HTMLElement>(`[data-testid="${id}"]`);
          const r = btn?.getBoundingClientRect() ?? null;
          return {
            id,
            found: Boolean(btn && r && r.width > 0 && r.height > 0),
            inside: Boolean(
              r &&
                r.left >= bar.left - 1 &&
                r.right <= bar.right + 1 &&
                r.top >= bar.top - 1 &&
                r.bottom <= bar.bottom + 1,
            ),
            textTrimmed: Boolean(btn && btn.scrollWidth <= btn.clientWidth + 1),
          };
        });
        return {
          missing: false as const,
          scrollWidth: toolbar.scrollWidth,
          clientWidth: toolbar.clientWidth,
          controls,
        };
      }, expectOpenLogsBtn);

      expect(report.missing, `${label} toolbar present`).toBe(false);
      if (report.missing) return;
      expect(report.scrollWidth, `${label} toolbar scrollWidth <= clientWidth`).toBeLessThanOrEqual(
        report.clientWidth,
      );
      for (const c of report.controls) {
        expect(c.found, `${label} button ${c.id} rendered`).toBe(true);
        expect(c.inside, `${label} button ${c.id} inside toolbar rect`).toBe(true);
        expect(c.textTrimmed, `${label} button ${c.id} text unclipped`).toBe(true);
      }
    };

    const assertMobilePlayheadBounds = async (label: string) => {
      const report = await page.evaluate(() => {
        const playhead = document.querySelector<HTMLElement>('[data-testid="timeline-playhead"]');
        const lanes = Array.from(document.querySelectorAll<HTMLElement>('.timeline-deck__lane'));
        const overlay = document.querySelector<HTMLElement>('[data-testid="timeline-causal-overlay"]');
        const seams = Array.from(
          document.querySelectorAll<HTMLElement>('[data-fold-variant="seam"]'),
        );
        const lastLane = lanes[lanes.length - 1];
        if (!playhead || !lastLane || !overlay) return { missing: true as const };
        const ph = playhead.getBoundingClientRect();
        const ll = lastLane.getBoundingClientRect();
        const ov = overlay.getBoundingClientRect();
        const maxSeamBottom = seams.reduce(
          (maxB, el) => Math.max(maxB, el.getBoundingClientRect().bottom),
          0,
        );
        return {
          missing: false as const,
          playheadBottom: ph.bottom,
          lastLaneBottom: ll.bottom,
          overlayBottom: ov.bottom,
          maxSeamBottom,
        };
      });
      expect(report.missing, `${label} track grid elements present`).toBe(false);
      if (report.missing) return;
      expect(
        Math.abs(report.playheadBottom - report.lastLaneBottom),
        `${label} playhead bottom matches Leo's 5th track`,
      ).toBeLessThanOrEqual(2);
      expect(report.overlayBottom, `${label} overlay bottom <= 5th track`).toBeLessThanOrEqual(
        report.lastLaneBottom + 2,
      );
      expect(report.maxSeamBottom, `${label} seam fold bottom <= 5th track`).toBeLessThanOrEqual(
        report.lastLaneBottom + 2,
      );
    };

    // 1. 390x844 mobile_half & mobile_full
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_half');
    await assertMobileToolbarContainment('390x844 mobile_half', true);
    await assertMobilePlayheadBounds('390x844 mobile_half collapsed');
    await page.getByTestId('timeline-rail-expand-ara').tap();
    await assertMobilePlayheadBounds('390x844 mobile_half expanded');
    await page.getByTestId('timeline-rail-expand-ara').tap();

    await page.getByTestId('mobile-timeline-open-logs-btn').tap();
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_full');
    await assertMobileToolbarContainment('390x844 mobile_full', false);
    await assertMobilePlayheadBounds('390x844 mobile_full collapsed');
    await page.getByTestId('timeline-rail-expand-ara').tap();
    await assertMobilePlayheadBounds('390x844 mobile_full expanded');
    await page.getByTestId('timeline-rail-expand-ara').tap();
    await assertMobileReplayChromeNonOverlap(page, '390x844 mobile_full Rev 3');

    // 2. 844x390 landscape right sheet
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute(
      'data-layout-mode',
      'mobile_landscape_right',
    );
    await assertMobileToolbarContainment('844x390 landscape', false);
    await assertMobilePlayheadBounds('844x390 landscape collapsed');
    await assertMobileReplayChromeNonOverlap(page, '844x390 landscape Rev 3');

    // 3. Simulated 669x547 WKWebView
    await installSimulatedVisualViewport(page, { width: 669, height: 547, scale: 1 });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_half');
    await assertMobileToolbarContainment('669x547 wkwebview mobile_half', true);
    await assertMobilePlayheadBounds('669x547 wkwebview collapsed');

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile Issue #46 Rev 3');
    await assertZeroEmojiInDom(page, 'mobile Issue #46 Rev 3');
    await assertZeroCjkInDom(page, 'mobile Issue #46 Rev 3');
    expect(errors).toEqual([]);
  });

  test('Stage 2 Phase B Rev 4 Mobile: Bidirectional touch scroll, sticky Dec 01 corner/ruler/cap, 0px playhead overshoot, scroll-aware Idle Fold HUD & UTC logs', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const cdp = await page.context().newCDPSession(page);
    const dispatchTouchDrag = async (
      startX: number,
      startY: number,
      endX: number,
      endY: number,
      steps = 10,
    ) => {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: Math.round(startX), y: Math.round(startY), id: 1 }],
      });
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        await page.waitForTimeout(16);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [
            {
              x: Math.round(startX + (endX - startX) * t),
              y: Math.round(startY + (endY - startY) * t),
              id: 1,
            },
          ],
        });
      }
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
    };

    const assertMobileScrolledAlignment = async (
      label: string,
      opts: { requireVerticalScroll: boolean; requireHorizontalPan: boolean },
    ) => {
      const audit = await page.evaluate(() => {
        const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
        const scroller = document.querySelector<HTMLElement>('[data-testid="timeline-track-scroller"]');
        const corner = document.querySelector<HTMLElement>('.timeline-deck__rail-corner');
        const ruler = document.querySelector<HTMLElement>('[data-testid="timeline-ruler"]');
        const cap = document.querySelector<HTMLElement>('[data-testid="timeline-playhead-cap"]');
        const playhead = document.querySelector<HTMLElement>('[data-testid="timeline-playhead"]');
        const overlay = document.querySelector<HTMLElement>('[data-testid="timeline-causal-overlay"]');
        const seams = Array.from(document.querySelectorAll<HTMLElement>('[data-fold-variant="seam"]'));
        const kaiRail = document.querySelector<HTMLElement>('[data-testid="timeline-rail-row-kai"]');
        const kaiLane = document.querySelector<HTMLElement>('[data-testid="timeline-lane-kai"]');
        const leoRail = document.querySelector<HTMLElement>('[data-testid="timeline-rail-row-leo"]');
        const leoLane = document.querySelector<HTMLElement>('[data-testid="timeline-lane-leo"]');
        if (
          !body ||
          !scroller ||
          !corner ||
          !ruler ||
          !cap ||
          !playhead ||
          !overlay ||
          !kaiRail ||
          !kaiLane ||
          !leoRail ||
          !leoLane
        ) {
          return null;
        }
        const br = body.getBoundingClientRect();
        const cr = corner.getBoundingClientRect();
        const rr = ruler.getBoundingClientRect();
        const capR = cap.getBoundingClientRect();
        const phR = playhead.getBoundingClientRect();
        const ovR = overlay.getBoundingClientRect();
        const krR = kaiRail.getBoundingClientRect();
        const klR = kaiLane.getBoundingClientRect();
        const lrR = leoRail.getBoundingClientRect();
        const llR = leoLane.getBoundingClientRect();
        const maxSeamBottom = seams.reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), 0);
        return {
          scrollTop: body.scrollTop,
          scrollLeft: scroller.scrollLeft,
          nleVarPx: Number.parseFloat(body.style.getPropertyValue('--nle-scroll-top') || '0'),
          cornerTopDiff: Math.abs(cr.top - br.top),
          rulerTopDiff: Math.abs(rr.top - br.top),
          capInsideRulerY: capR.top >= rr.top - 1 && capR.bottom <= rr.bottom + 1,
          kaiTopDiff: Math.abs(krR.top - klR.top),
          kaiBottomDiff: Math.abs(krR.bottom - klR.bottom),
          leoTopDiff: Math.abs(lrR.top - llR.top),
          leoBottomDiff: Math.abs(lrR.bottom - llR.bottom),
          playheadOvershoot: Math.abs(phR.bottom - llR.bottom),
          overlayBottom: ovR.bottom,
          leoBottom: llR.bottom,
          maxSeamBottom,
        };
      });

      expect(audit, `${label} scroll metrics`).not.toBeNull();
      if (opts.requireVerticalScroll) {
        expect(audit!.scrollTop, `${label} vertical touch scroll moved nle-body`).toBeGreaterThan(5);
      }
      if (opts.requireHorizontalPan) {
        expect(audit!.scrollLeft, `${label} horizontal touch pan moved scroller`).toBeGreaterThan(5);
      }
      expect(Math.abs(audit!.nleVarPx - audit!.scrollTop), `${label} --nle-scroll-top synced`).toBeLessThanOrEqual(2);
      expect(audit!.cornerTopDiff, `${label} sticky corner top`).toBeLessThanOrEqual(1.5);
      expect(audit!.rulerTopDiff, `${label} sticky ruler top`).toBeLessThanOrEqual(1.5);
      expect(audit!.capInsideRulerY, `${label} playhead cap inside ruler`).toBe(true);
      expect(audit!.kaiTopDiff, `${label} Kai rail/lane top`).toBeLessThanOrEqual(1);
      expect(audit!.kaiBottomDiff, `${label} Kai rail/lane bottom`).toBeLessThanOrEqual(1);
      expect(audit!.leoTopDiff, `${label} Leo rail/lane top`).toBeLessThanOrEqual(1);
      expect(audit!.leoBottomDiff, `${label} Leo rail/lane bottom`).toBeLessThanOrEqual(1);
      expect(audit!.playheadOvershoot, `${label} 0px playhead overshoot`).toBeLessThanOrEqual(2);
      expect(audit!.overlayBottom, `${label} overlay <= Leo bottom`).toBeLessThanOrEqual(audit!.leoBottom + 2);
      expect(audit!.maxSeamBottom, `${label} seams <= Leo bottom`).toBeLessThanOrEqual(audit!.leoBottom + 2);
    };

    // 1. 390x844 mobile_half: sticky 46px Dec 01 corner, 4x touch pan, 0px overshoot & mobile_full UTC logs
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_half');

    const cornerAudit = await page.evaluate(() => {
      const corner = document.querySelector<HTMLElement>('.timeline-deck__rail-corner');
      const badge = document.querySelector<HTMLElement>('[data-testid="timeline-date-badge"]');
      const ruler = document.querySelector<HTMLElement>('[data-testid="timeline-ruler"]');
      const firstTick = ruler?.querySelector<HTMLElement>('.timeline-deck__ruler-tick[data-tick-edge="start"]');
      const folds = Array.from(ruler?.querySelectorAll<HTMLElement>('[data-fold-variant="ruler"]') ?? []);
      const scroller = document.querySelector<HTMLElement>('[data-testid="timeline-track-scroller"]');
      if (!corner || !badge || !ruler || !scroller) return null;
      const cr = corner.getBoundingClientRect();
      const br = badge.getBoundingClientRect();
      const intersects = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) > Math.max(a.left, b.left) + 0.5 &&
        Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 0.5;
      return {
        cornerW: cr.width,
        cornerOverflow: corner.scrollWidth - corner.clientWidth,
        badgeText: badge.textContent ?? '',
        badgeOverflow: badge.scrollWidth - badge.clientWidth,
        badgeIntersects: Boolean(
          (firstTick && intersects(br, firstTick.getBoundingClientRect())) ||
            folds.some((f) => intersects(br, f.getBoundingClientRect())),
        ),
        scrollerTouchAction: getComputedStyle(scroller).touchAction,
      };
    });
    expect(cornerAudit).not.toBeNull();
    expect(Math.round(cornerAudit!.cornerW)).toBe(46);
    expect(cornerAudit!.cornerOverflow).toBeLessThanOrEqual(1);
    expect(cornerAudit!.badgeText).toBe('Dec 01');
    expect(cornerAudit!.badgeOverflow).toBeLessThanOrEqual(1);
    expect(cornerAudit!.badgeIntersects).toBe(false);
    expect(cornerAudit!.scrollerTouchAction).toContain('pan-x');
    expect(cornerAudit!.scrollerTouchAction).toContain('pan-y');

    await page.getByTestId('timeline-rail-expand-ara').tap();
    await page.getByTestId('timeline-zoom-4x').tap();
    const scBox844 = (await page.getByTestId('timeline-track-scroller').boundingBox())!;
    const bodyBox844 = (await page.locator('.timeline-deck__nle-body').boundingBox())!;
    const y844 = Math.min(bodyBox844.y + bodyBox844.height - 20, scBox844.y + 140);
    await dispatchTouchDrag(scBox844.x + scBox844.width * 0.8, y844, scBox844.x + scBox844.width * 0.2, y844);
    await page.waitForTimeout(100);
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'half');
    await assertMobileScrolledAlignment('390x844 mobile_half 4x pan', {
      requireVerticalScroll: false,
      requireHorizontalPan: true,
    });

    // Mobile UTC logs & Active 5h 06m in mobile_full
    await page.getByTestId('timeline-rail-select-ara').tap();
    await page.getByTestId('mobile-timeline-open-logs-btn').tap();
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_full');
    await expect(page.getByTestId('block-log-duration')).toHaveText('Active 5h 06m');
    const mobileOffsets = await page.locator('.block-log-panel__offset').allTextContents();
    expect(mobileOffsets.length).toBeGreaterThan(3);
    expect(mobileOffsets.every((t) => /^\d{2}:\d{2}:\d{2}$/.test(t))).toBe(true);
    const mobileBodyText = await page.evaluate(() => document.body.innerText);
    expect(mobileBodyText).not.toMatch(/\b(74:15|238:33|370:21|380m)\b/);

    // 2. 390x667 mobile_half (vertical overflow 199 < 250): bidirectional touch scroll, sticky ruler/corner/cap, scroll-aware Idle Fold HUD & 2-tap Leo clip
    await page.setViewportSize({ width: 390, height: 667 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_half');
    await page.getByTestId('timeline-rail-expand-ara').tap();
    await page.getByTestId('timeline-zoom-4x').tap();

    const scBox667 = (await page.getByTestId('timeline-track-scroller').boundingBox())!;
    const bodyBox667 = (await page.locator('.timeline-deck__nle-body').boundingBox())!;
    const midX667 = scBox667.x + scBox667.width * 0.6;
    const bottomY667 = bodyBox667.y + bodyBox667.height - 20;
    const topY667 = bodyBox667.y + 38;

    await dispatchTouchDrag(scBox667.x + scBox667.width * 0.82, bottomY667, scBox667.x + scBox667.width * 0.2, bottomY667);
    await dispatchTouchDrag(midX667, bottomY667, midX667, topY667);
    await page.waitForTimeout(120);

    await expect(page.locator('#stageViewport')).toHaveAttribute('data-sheet-detent', 'half');
    await assertMobileScrolledAlignment('390x667 mobile_half bidirectional touch', {
      requireVerticalScroll: true,
      requireHorizontalPan: true,
    });

    // Scroll-aware Stealth Idle Fold HUD when scrolled on 390x667 mobile_half
    const rulerFoldInfo = await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>('[data-testid="timeline-track-scroller"]');
      const btn = document.querySelector<HTMLElement>('[data-fold-variant="ruler"]');
      if (!scroller || !btn) return null;
      const scR = scroller.getBoundingClientRect();
      const bR = btn.getBoundingClientRect();
      scroller.scrollLeft = Math.max(0, scroller.scrollLeft + (bR.left - scR.left) - scR.width / 2);
      return btn.getAttribute('data-fold-group-id');
    });
    expect(rulerFoldInfo).toBeTruthy();
    const phBeforeFoldTap = await page.getByTestId('timeline-playhead').getAttribute('data-playhead-sim-ms');
    await page.getByTestId(`timeline-idle-fold-ruler-${rulerFoldInfo!}`).tap();
    const hud = page.getByTestId('timeline-idle-fold-hud');
    await expect(hud).toHaveAttribute('data-visible', 'true');
    await expect(page.getByTestId('timeline-playhead')).toHaveAttribute('data-playhead-sim-ms', phBeforeFoldTap!);
    const hudText = await hud.textContent();
    expect(hudText).toMatch(/\d{2}:\d{2}:\d{2}\s*-\s*\d{2}:\d{2}:\d{2}/);
    const hudClamp = await page.evaluate(() => {
      const root = document.getElementById('root')?.getBoundingClientRect();
      const h = document.querySelector<HTMLElement>('[data-testid="timeline-idle-fold-hud"]')?.getBoundingClientRect();
      return { root, h };
    });
    expect(hudClamp.h!.left).toBeGreaterThanOrEqual(hudClamp.root!.left - 1);
    expect(hudClamp.h!.right).toBeLessThanOrEqual(hudClamp.root!.right + 1);
    expect(hudClamp.h!.top).toBeGreaterThanOrEqual(hudClamp.root!.top - 1);
    expect(hudClamp.h!.bottom).toBeLessThanOrEqual(hudClamp.root!.bottom + 1);

    // Confirm Leo clip is 2-tap selectable while scrolled down, then reset scrollTop -> --nle-scroll-top resets to 0px
    await page.getByTestId('timeline-zoom-fit').tap();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
      if (body) {
        body.scrollTop = body.scrollHeight;
        body.dispatchEvent(new Event('scroll'));
      }
    });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await page.getByTestId('timeline-clip-factory-14-27').tap();
    await page.getByTestId('timeline-clip-factory-14-27').tap();
    await expect(page.getByTestId('timeline-clip-factory-14-27')).toHaveAttribute('data-selected', 'true');

    await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
      if (body) {
        body.scrollTop = 0;
        body.dispatchEvent(new Event('scroll'));
      }
    });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    const mobileResetVar = await page.evaluate(() =>
      document.querySelector<HTMLElement>('.timeline-deck__nle-body')?.style.getPropertyValue('--nle-scroll-top'),
    );
    expect(mobileResetVar).toBe('0px');

    // 3. Simulated 669x547 offset WKWebView (+24,+12) paced touch drag + scrolled Stealth HUD clamp
    await installSimulatedVisualViewport(page, {
      width: 669,
      height: 547,
      offsetLeft: 24,
      offsetTop: 12,
      scale: 1,
    });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_half');
    await page.getByTestId('timeline-rail-expand-ara').tap();
    const scBoxWk = (await page.getByTestId('timeline-track-scroller').boundingBox())!;
    const bodyBoxWk = (await page.locator('.timeline-deck__nle-body').boundingBox())!;
    const wkMidX = scBoxWk.x + scBoxWk.width * 0.5;
    await dispatchTouchDrag(wkMidX, bodyBoxWk.y + bodyBoxWk.height - 16, wkMidX, bodyBoxWk.y + 34);
    await page.waitForTimeout(100);
    const wkScrollTop = await page.evaluate(
      () => document.querySelector<HTMLElement>('.timeline-deck__nle-body')?.scrollTop ?? 0,
    );
    expect(wkScrollTop, '669x547 WKWebView vertical touch scroll moved nle-body').toBeGreaterThan(10);

    const wkFoldId = await page.evaluate(() =>
      document.querySelector<HTMLElement>('[data-fold-variant="ruler"]')?.getAttribute('data-fold-group-id'),
    );
    expect(wkFoldId).toBeTruthy();
    await page.getByTestId(`timeline-idle-fold-ruler-${wkFoldId!}`).tap();
    await expect(page.getByTestId('timeline-idle-fold-hud')).toHaveAttribute('data-visible', 'true');
    const wkBoxes = await page.evaluate(() => {
      const root = document.getElementById('root')?.getBoundingClientRect();
      const h = document.querySelector<HTMLElement>('[data-testid="timeline-idle-fold-hud"]')?.getBoundingClientRect();
      return { root, h };
    });
    expect(wkBoxes.h!.left).toBeGreaterThanOrEqual(24 - 1);
    expect(wkBoxes.h!.right).toBeLessThanOrEqual(24 + 669 + 1);
    expect(wkBoxes.h!.top).toBeGreaterThanOrEqual(12 - 1);
    expect(wkBoxes.h!.bottom).toBeLessThanOrEqual(12 + 547 + 1);
    expect(wkBoxes.h!.left).toBeGreaterThanOrEqual(wkBoxes.root!.left - 1);
    expect(wkBoxes.h!.right).toBeLessThanOrEqual(wkBoxes.root!.right + 1);

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile Issue #46 Rev 4');
    await assertZeroEmojiInDom(page, 'mobile Issue #46 Rev 4');
    await assertZeroCjkInDom(page, 'mobile Issue #46 Rev 4');
    expect(errors).toEqual([]);
  });

  test('Stage 2 Phase B Rev 5 Mobile: playhead cap clamping and 06:56/13:07 ruler tick 0px overlap across half, full, landscape, and WKWebView', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const assertMobileRulerGeometryClean = async (
      label: string,
      opts: { expectedStart: string; expectedEnd: string; checkStartVisibleInViewport: boolean },
    ) => {
      const report = await page.evaluate((checkStartVis) => {
        const ruler = document.querySelector<HTMLElement>('[data-testid="timeline-ruler"]');
        const cap = document.querySelector<HTMLElement>('[data-testid="timeline-playhead-cap"]');
        const playhead = document.querySelector<HTMLElement>('[data-testid="timeline-playhead"]');
        const leoLane = document.querySelector<HTMLElement>('[data-testid="timeline-lane-leo"]');
        const badge = document.querySelector<HTMLElement>('[data-testid="timeline-date-badge"]');
        const corner = document.querySelector<HTMLElement>('.timeline-deck__rail-corner');
        const scroller = document.querySelector<HTMLElement>('[data-testid="timeline-track-scroller"]');
        if (!ruler || !cap || !playhead || !leoLane || !corner || !scroller) {
          return { missing: true as const };
        }

        const ticks = Array.from(ruler.querySelectorAll<HTMLElement>('.timeline-deck__ruler-tick'));
        const rr = ruler.getBoundingClientRect();
        const cr = cap.getBoundingClientRect();
        const pr = playhead.getBoundingClientRect();
        const lr = leoLane.getBoundingClientRect();
        const cornerR = corner.getBoundingClientRect();
        const badgeR = badge?.getBoundingClientRect() ?? null;
        const scrollerR = scroller.getBoundingClientRect();

        const overlapArea = (
          a: { left: number; right: number; top: number; bottom: number },
          b: { left: number; right: number; top: number; bottom: number },
        ) => {
          const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          return w * h;
        };

        const clipToScroller = (r: DOMRect) => ({
          left: Math.max(r.left, scrollerR.left),
          right: Math.min(r.right, scrollerR.right),
          top: Math.max(r.top, scrollerR.top),
          bottom: Math.min(r.bottom, scrollerR.bottom),
        });

        const tickMetrics = ticks.map((el) => {
          const r = el.getBoundingClientRect();
          const visR = clipToScroller(r);
          return {
            text: el.textContent ?? '',
            edge: el.getAttribute('data-tick-edge'),
            width: r.width,
            height: r.height,
            insideRuler: r.left >= rr.left - 0.5 && r.right <= rr.right + 0.5 && r.top >= rr.top - 0.5 && r.bottom <= rr.bottom + 0.5,
            overflow: el.scrollWidth - el.clientWidth,
            capOverlap: overlapArea(cr, r),
            badgeOverlap: badgeR ? overlapArea(badgeR, visR) : 0,
            cornerOverlap: overlapArea(cornerR, visR),
            insideViewportX: r.left >= scrollerR.left - 0.5 && r.right <= scrollerR.right + 0.5,
          };
        });

        let maxTickTickOverlap = 0;
        for (let i = 0; i < ticks.length; i += 1) {
          const ri = ticks[i].getBoundingClientRect();
          for (let j = i + 1; j < ticks.length; j += 1) {
            const area = overlapArea(ri, ticks[j].getBoundingClientRect());
            if (area > maxTickTickOverlap) maxTickTickOverlap = area;
          }
        }

        const visCap = clipToScroller(cr);
        return {
          missing: false as const,
          rulerH: rr.height,
          capContained:
            cr.left >= rr.left - 0.5 &&
            cr.right <= rr.right + 0.5 &&
            cr.top >= rr.top - 0.5 &&
            cr.bottom <= rr.bottom + 0.5,
          playheadOvershoot: Math.abs(pr.bottom - lr.bottom),
          capBadgeOverlap: badgeR ? overlapArea(visCap, badgeR) : 0,
          capCornerOverlap: overlapArea(visCap, cornerR),
          maxTickTickOverlap,
          tickMetrics,
          checkStartVis,
        };
      }, opts.checkStartVisibleInViewport);

      expect(report.missing, `${label} mobile ruler geometry nodes present`).toBe(false);
      if (report.missing) return;
      expect(report.rulerH, `${label} ruler height 26px`).toBeGreaterThanOrEqual(25);
      expect(report.rulerH, `${label} ruler height 26px`).toBeLessThanOrEqual(27);
      expect(report.capContained, `${label} playhead cap contained in ruler`).toBe(true);
      expect(report.playheadOvershoot, `${label} 0px playhead bottom overshoot`).toBeLessThanOrEqual(2);
      expect(report.capBadgeOverlap, `${label} 0px cap-vs-badge overlap`).toBe(0);
      expect(report.capCornerOverlap, `${label} 0px cap-vs-corner overlap`).toBe(0);
      expect(report.maxTickTickOverlap, `${label} 0px tick-vs-tick overlap`).toBe(0);

      const startTick = report.tickMetrics.find((t) => t.edge === 'start');
      const endTick = report.tickMetrics.find((t) => t.edge === 'end');
      expect(startTick, `${label} start tick rendered`).toBeDefined();
      expect(endTick, `${label} end tick rendered`).toBeDefined();
      expect(startTick!.text, `${label} start tick text`).toBe(opts.expectedStart);
      expect(endTick!.text, `${label} end tick text`).toBe(opts.expectedEnd);
      if (opts.checkStartVisibleInViewport) {
        expect(startTick!.insideViewportX, `${label} start tick visible in viewport`).toBe(true);
      }

      for (const t of report.tickMetrics) {
        expect(t.width).toBeGreaterThan(0);
        expect(t.height).toBeGreaterThan(0);
        expect(t.insideRuler, `${label} tick "${t.text}" unclipped`).toBe(true);
        expect(t.overflow).toBeLessThanOrEqual(1);
        expect(t.capOverlap, `${label} 0px cap overlap on "${t.text}"`).toBe(0);
        expect(t.badgeOverlap, `${label} 0px badge overlap on "${t.text}"`).toBe(0);
        expect(t.cornerOverlap, `${label} 0px corner overlap on "${t.text}"`).toBe(0);
      }
    };

    const seekMobileRulerEdge = async (edge: 'start' | 'end') => {
      await page.evaluate((targetEdge) => {
        const scroller = document.querySelector<HTMLElement>('[data-testid="timeline-track-scroller"]');
        if (scroller) {
          scroller.scrollLeft = targetEdge === 'start' ? 0 : scroller.scrollWidth;
        }
      }, edge);
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      const boxes = await page.evaluate(() => {
        const ruler = document.querySelector<HTMLElement>('[data-testid="timeline-ruler"]');
        const scroller = document.querySelector<HTMLElement>('[data-testid="timeline-track-scroller"]');
        if (!ruler || !scroller) return null;
        return { rr: ruler.getBoundingClientRect(), sr: scroller.getBoundingClientRect() };
      });
      expect(boxes).not.toBeNull();
      const clickX =
        edge === 'start'
          ? Math.max(boxes!.sr.left + 2, boxes!.rr.left + 2)
          : Math.min(boxes!.sr.right - 2, boxes!.rr.right - 2);
      const clickY = boxes!.rr.top + boxes!.rr.height / 2;
      await page.mouse.click(clickX, clickY);
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      const valAttr = edge === 'start' ? 'aria-valuemin' : 'aria-valuemax';
      const targetVal = await page.getByTestId('timeline-ruler').getAttribute(valAttr);
      await expect(page.getByTestId('timeline-ruler')).toHaveAttribute('aria-valuenow', targetVal!);
    };

    const verifyModeEdges = async (label: string) => {
      await assertMobileRulerGeometryClean(`${label} startup Fit`, {
        expectedStart: '06:56',
        expectedEnd: '13:07',
        checkStartVisibleInViewport: true,
      });
      await page.getByTestId('timeline-zoom-4x').tap();
      await assertMobileRulerGeometryClean(`${label} startup 4x`, {
        expectedStart: '06:56:45',
        expectedEnd: '13:07:06',
        checkStartVisibleInViewport: true,
      });
      await seekMobileRulerEdge('start');
      await assertMobileRulerGeometryClean(`${label} t=0 4x`, {
        expectedStart: '06:56:45',
        expectedEnd: '13:07:06',
        checkStartVisibleInViewport: true,
      });
      await page.getByTestId('timeline-zoom-fit').tap();
      await assertMobileRulerGeometryClean(`${label} t=0 Fit`, {
        expectedStart: '06:56',
        expectedEnd: '13:07',
        checkStartVisibleInViewport: true,
      });
      await seekMobileRulerEdge('end');
      await assertMobileRulerGeometryClean(`${label} t=end Fit`, {
        expectedStart: '06:56',
        expectedEnd: '13:07',
        checkStartVisibleInViewport: false,
      });
      await page.getByTestId('timeline-zoom-4x').tap();
      await assertMobileRulerGeometryClean(`${label} t=end 4x`, {
        expectedStart: '06:56:45',
        expectedEnd: '13:07:06',
        checkStartVisibleInViewport: false,
      });
    };

    // 1. 390x844 mobile_half + mobile_full
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_half');
    await verifyModeEdges('390x844 mobile_half');

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await page.getByTestId('mobile-timeline-open-logs-btn').tap();
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_full');
    await expect(page.getByTestId('block-log-duration')).toHaveText('Active 5h 06m');
    await verifyModeEdges('390x844 mobile_full');

    // 2. 844x390 mobile_landscape_right
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute(
      'data-layout-mode',
      'mobile_landscape_right',
    );
    await verifyModeEdges('844x390 landscape_right');

    // 3. 669x547 simulated WKWebView
    await installSimulatedVisualViewport(page, { width: 669, height: 547, scale: 1 });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toHaveAttribute('data-layout-mode', 'mobile_half');
    await verifyModeEdges('669x547 WKWebView');

    await assertNoHorizontalOverflowAndUniqueIds(page, 'mobile Issue #46 Rev 5');
    await assertZeroEmojiInDom(page, 'mobile Issue #46 Rev 5');
    await assertZeroCjkInDom(page, 'mobile Issue #46 Rev 5');
    expect(errors).toEqual([]);
  });

  test('Issue #47 Mobile & WKWebView: Version D comms, compact QA verdict caption, transfer Monument & zero overlap across 390x844, 844x390 & 669x547', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. 390x844 Portrait: Version D comms + compact QA verdict caption + chrome non-overlap
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&scenario=choreo-comms&replay=1');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('voice-projection-bust').first()).toBeVisible();
    await assertMobileChromeNonOverlap(page, '390x844 choreo-comms');

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-qa-verdicts&replay=1');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('aero-probe-orb').first()).toHaveAttribute('data-compact', 'true');
    await expect(page.getByTestId('aero-probe-verdict-revise')).toBeVisible();
    const mobileSpeedCycle = page.getByTestId('workbench-speed-cycle');
    await expect(mobileSpeedCycle).toHaveText('1x');
    await expect(page.getByTestId('stage-conversation-caption')).toHaveCount(0);
    await mobileSpeedCycle.click();
    await expect(mobileSpeedCycle).toHaveText('2x');
    await expect(page.getByTestId('stage-conversation-caption')).toHaveCount(0);
    await mobileSpeedCycle.click();
    await expect(mobileSpeedCycle).toHaveText('3x');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('stage-conversation-caption')).toHaveAttribute(
      'data-caption-kind',
      'dialogue',
    );
    await assertMobileChromeNonOverlap(page, '390x844 choreo-qa-verdicts REVISE');

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&loop=qa');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('aero-probe-orb').first()).toHaveAttribute('data-compact', 'true');
    await expect(page.getByTestId('stage-conversation-caption')).toHaveAttribute(
      'data-caption-kind',
      'qa-verdict',
    );
    await assertMobileChromeNonOverlap(page, '390x844 loop=qa compact QA verdict caption');

    // 2. 844x390 Landscape: single compact Outbox Monument on quad & standard Monument + Drone on choreo-transfer
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('./?freeze=1&clock=09:42&theme=watercolor&preset=quad');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('output-outbox-station')).toHaveCount(1);
    await expect(page.getByTestId('output-outbox-station')).toHaveAttribute('data-layout-mode', 'compact');
    await assertNoHorizontalOverflowAndUniqueIds(page, '844x390 quad compact');

    await page.goto('./?freeze=1&clock=09:42&theme=watercolor&scenario=choreo-transfer');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('output-outbox-station')).toHaveCount(1);
    await expect(page.getByTestId('output-outbox-station')).toHaveAttribute('data-layout-mode', 'standard');
    await expect(page.getByTestId('smart-transfer-drone').first()).toBeVisible();
    await assertNoHorizontalOverflowAndUniqueIds(page, '844x390 choreo-transfer');

    // 3. 669x547 WKWebView visualViewport: celebratory stage & zero overlap
    await installSimulatedVisualViewport(page, { width: 669, height: 547, scale: 1 });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&scenario=choreo-celebrate');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('celebration-effect').first()).toBeVisible();
    await assertMobileChromeNonOverlap(page, '669x547 WKWebView choreo-celebrate');
    await assertNoHorizontalOverflowAndUniqueIds(page, '669x547 WKWebView choreo-celebrate');
    await assertZeroEmojiInDom(page, 'mobile Issue #47 Version D');
    await assertZeroCjkInDom(page, 'mobile Issue #47 Version D');
    expect(errors).toEqual([]);
  });

  test('Issue #38 Mobile & 669x547 WKWebView: RuntimeConnectionChrome containment, non-overlap & SnapSheet yield', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. 390x844 Mobile Portrait
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42');
    await expect(page.getByTestId('runtime-pill')).toBeVisible();
    await page.getByTestId('runtime-pill').click();
    await expect(page.getByTestId('runtime-connection-popover')).toBeVisible();
    await assertMobileChromeNonOverlap(page, '390x844 runtime popover open');

    const popBoxMobile = await page.getByTestId('runtime-connection-popover').boundingBox();
    expect(popBoxMobile!.x).toBeGreaterThanOrEqual(0);
    expect(popBoxMobile!.x + popBoxMobile!.width).toBeLessThanOrEqual(390);

    // Opening Squads sheet closes runtime popover cleanly
    await page.getByTestId('dock-squads').click();
    await expect(page.getByTestId('runtime-connection-popover')).toHaveCount(0);
    await assertMobileChromeNonOverlap(page, '390x844 squads sheet after runtime');

    // 2. 669x547 WKWebView VisualViewport containment
    await installSimulatedVisualViewport(page, { width: 669, height: 547, scale: 1 });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42');
    await page.getByTestId('runtime-pill').click();
    await expect(page.getByTestId('runtime-connection-popover')).toBeVisible();
    const popBoxWk = await page.getByTestId('runtime-connection-popover').boundingBox();
    expect(popBoxWk!.x + popBoxWk!.width).toBeLessThanOrEqual(669);
    expect(popBoxWk!.y + popBoxWk!.height).toBeLessThanOrEqual(547);
    await assertMobileChromeNonOverlap(page, '669x547 WKWebView runtime popover');

    expect(errors).toEqual([]);
  });
});
