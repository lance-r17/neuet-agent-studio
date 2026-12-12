import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  installSimulatedVisualViewport,
  setSimulatedVisualViewport,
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

const FORBIDDEN_PROTOTYPE_COPY = [
  'Step 2+',
  'Build Roadmap',
  '2.5D',
  '01 Warm Daylight',
  '03 Cyber Neon',
  '04 Botanical Watercolor',
  'Chat Rooms',
] as const;

async function assertZeroEmojiInRenderedDom(page: Page, contextLabel: string) {
  const violations = await page.evaluate((pattern) => {
    const re = new RegExp(pattern, 'gu');
    const innerTextMatches = Array.from((document.body.innerText || '').matchAll(re), (m) => m[0]);
    const textContentMatches = Array.from(
      (document.body.textContent || '').matchAll(re),
      (m) => m[0],
    );
    return Array.from(new Set([...innerTextMatches, ...textContentMatches]));
  }, FORBIDDEN_EMOJI_PATTERN);

  expect(
    violations,
    `Expected zero emoji/dingbat glyphs in rendered DOM during "${contextLabel}"`,
  ).toEqual([]);
}

async function assertZeroCjkInRenderedDom(page: Page, contextLabel: string) {
  const violations = await page.evaluate(() => {
    const re = /[\u3400-\u9fff]/gu;
    const text = `${document.body.innerText || ''}\n${document.body.textContent || ''}`;
    return Array.from(new Set(Array.from(text.matchAll(re), (m) => m[0])));
  });

  expect(violations, `Expected zero CJK characters in rendered DOM during "${contextLabel}"`).toEqual(
    [],
  );
}

const DESKTOP_FLOATING_SURFACE_TEST_IDS = [
  'desktop-studio-island',
  'desktop-squad-drawer',
  'runtime-pill',
  'runtime-connection-popover',
  'desktop-environment-bar',
  'desktop-help-popover',
  'desktop-build-panel',
  'desktop-inspector-dock',
  'bottom-studio-deck',
  'studio-right-workbench',
  'view-switcher-popover',
  'desktop-bottom-dock',
  'command-agent-popover',
  'command-presets-popover',
  'approval-gate-card',
  'stage-replay-pill',
  'stage-replay-jump-gate',
  'background-gate-chip',
  'viewport-debug-pill',
  'timeline-idle-fold-hud',
  'stage-conversation-caption',
] as const;

const INTENTIONAL_PARENT_CHILD_PAIRS = new Set<string>([
  'desktop-inspector-dock::view-switcher-popover',
  'view-switcher-popover::desktop-inspector-dock',
  'studio-right-workbench::view-switcher-popover',
  'view-switcher-popover::studio-right-workbench',
  'bottom-studio-deck::timeline-idle-fold-hud',
  'timeline-idle-fold-hud::bottom-studio-deck',
  'studio-right-workbench::timeline-idle-fold-hud',
  'timeline-idle-fold-hud::studio-right-workbench',
]);

async function selectDesktopView(
  page: Page,
  viewId: 'inspector' | 'outputs' | 'roster' | 'thread',
) {
  if (viewId === 'thread') {
    const toggle = page.getByTestId('timeline-thread-toggle');
    if ((await toggle.count()) === 0) {
      await page.keyboard.press('t');
    }
    if ((await toggle.getAttribute('data-active')) !== 'true') {
      await toggle.click();
    }
    return;
  }
  await page.getByTestId('view-switcher-trigger').first().click();
  await page.getByTestId(`view-switcher-option-${viewId}`).click();
}

interface SurfaceRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function rectsOverlap(a: SurfaceRect, b: SurfaceRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

async function assertStageMemoryLensContainment(page: Page, contextLabel: string) {
  const lens = page.getByTestId('stage-memory-lens');
  const pill = page.getByTestId('stage-replay-pill');
  const stageVp = page.locator('#stageViewport');

  await expect(lens, `stage-memory-lens visible (${contextLabel})`).toBeVisible();

  const pointerEvents = await lens.evaluate((el) => getComputedStyle(el).pointerEvents);
  expect(pointerEvents, `stage-memory-lens pointer-events (${contextLabel})`).toBe('none');

  const vpBox = await stageVp.boundingBox();
  const lensBox = await lens.boundingBox();
  expect(vpBox, `#stageViewport box (${contextLabel})`).not.toBeNull();
  expect(lensBox, `stage-memory-lens box (${contextLabel})`).not.toBeNull();

  // Memory Lens intentionally overlays #stageViewport (inset 2px)
  expect(lensBox!.x, `lens left near stageViewport (${contextLabel})`).toBeGreaterThanOrEqual(vpBox!.x - 2);
  expect(lensBox!.y, `lens top near stageViewport (${contextLabel})`).toBeGreaterThanOrEqual(vpBox!.y - 2);
  expect(lensBox!.x + lensBox!.width, `lens right inside stageViewport (${contextLabel})`).toBeLessThanOrEqual(
    vpBox!.x + vpBox!.width + 2,
  );
  expect(lensBox!.y + lensBox!.height, `lens bottom inside stageViewport (${contextLabel})`).toBeLessThanOrEqual(
    vpBox!.y + vpBox!.height + 2,
  );

  // StageReplayPill is retired when Timeline workbench owns transport; check workbench or legacy pill
  if ((await pill.count()) > 0 && (await pill.isVisible())) {
    const pillBox = await pill.boundingBox();
    expect(pillBox, `stage-replay-pill box (${contextLabel})`).not.toBeNull();
    expect(pillBox!.x, `pill left inside lens (${contextLabel})`).toBeGreaterThanOrEqual(lensBox!.x - 1);
    expect(pillBox!.y, `pill top inside lens (${contextLabel})`).toBeGreaterThanOrEqual(lensBox!.y - 1);
    expect(pillBox!.x + pillBox!.width, `pill right inside lens (${contextLabel})`).toBeLessThanOrEqual(
      lensBox!.x + lensBox!.width + 1,
    );
    expect(pillBox!.y + pillBox!.height, `pill bottom inside lens (${contextLabel})`).toBeLessThanOrEqual(
      lensBox!.y + lensBox!.height + 1,
    );
  } else {
    const bottomVisible = await page.getByTestId('bottom-studio-deck').isVisible();
    const rightVisible = await page.getByTestId('studio-right-workbench').isVisible();
    const jumpGateVisible = await page.getByTestId('stage-replay-jump-gate').isVisible();
    expect(
      bottomVisible || rightVisible || jumpGateVisible,
      `Active Timeline workbench or interrupt chip visible (${contextLabel})`,
    ).toBe(true);
  }
}

async function assertZeroDesktopSurfaceOverlap(page: Page, contextLabel: string) {
  const vp = page.viewportSize() || { width: 1440, height: 900 };
  const rects: SurfaceRect[] = [];

  for (const testId of DESKTOP_FLOATING_SURFACE_TEST_IDS) {
    const loc = page.getByTestId(testId);
    if ((await loc.count()) === 0) continue;
    if (!(await loc.isVisible())) continue;
    const box = await loc.boundingBox();
    expect(box, `Visible surface ${testId} has boundingBox (${contextLabel})`).not.toBeNull();
    expect(box!.x, `${testId} left >= 0 (${contextLabel})`).toBeGreaterThanOrEqual(0);
    expect(box!.y, `${testId} top >= 0 (${contextLabel})`).toBeGreaterThanOrEqual(0);
    expect(
      box!.x + box!.width,
      `${testId} right <= ${vp.width} (${contextLabel})`,
    ).toBeLessThanOrEqual(vp.width);
    expect(
      box!.y + box!.height,
      `${testId} bottom <= ${vp.height} (${contextLabel})`,
    ).toBeLessThanOrEqual(vp.height);
    rects.push({ id: testId, ...box! });
  }

  const calloutLocs = page.locator('#stageHtmlOverlayLayer [data-testid^="stage-conversation-callout-"]');
  const calloutCount = await calloutLocs.count();
  for (let cIdx = 0; cIdx < calloutCount; cIdx++) {
    const loc = calloutLocs.nth(cIdx);
    if (!(await loc.isVisible())) continue;
    const tid = (await loc.getAttribute('data-testid')) || `stage-conversation-callout-${cIdx}`;
    const box = await loc.boundingBox();
    expect(box, `Visible overlay ${tid} has boundingBox (${contextLabel})`).not.toBeNull();
    expect(box!.x, `${tid} left >= 0 (${contextLabel})`).toBeGreaterThanOrEqual(0);
    expect(box!.y, `${tid} top >= 0 (${contextLabel})`).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width, `${tid} right <= ${vp.width} (${contextLabel})`).toBeLessThanOrEqual(vp.width);
    expect(box!.y + box!.height, `${tid} bottom <= ${vp.height} (${contextLabel})`).toBeLessThanOrEqual(vp.height);
    rects.push({ id: tid, ...box! });
  }

  const overlaps: string[] = [];
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      if (INTENTIONAL_PARENT_CHILD_PAIRS.has(`${rects[i].id}::${rects[j].id}`)) {
        continue;
      }
      if (rectsOverlap(rects[i], rects[j])) {
        overlaps.push(
          `${rects[i].id} (${Math.round(rects[i].x)},${Math.round(rects[i].y)} ${Math.round(rects[i].width)}x${Math.round(rects[i].height)}) overlaps ${rects[j].id} (${Math.round(rects[j].x)},${Math.round(rects[j].y)} ${Math.round(rects[j].width)}x${Math.round(rects[j].height)})`,
        );
      }
    }
  }

  expect(overlaps, `Zero pairwise floating-island overlap (${contextLabel})`).toEqual([]);
}

async function assertZeroDuplicateIdsAndPrototypeCopy(page: Page, contextLabel: string) {
  const audit = await page.evaluate((bannedList) => {
    const seen = new Map<string, number>();
    for (const el of Array.from(document.querySelectorAll('[id]'))) {
      seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    }
    const duplicateIds = Array.from(seen.entries())
      .filter(([, count]) => count > 1)
      .map(([id, count]) => `${id}:${count}`);

    const text = `${document.body.innerText || ''}\n${document.body.textContent || ''}`;
    const foundBanned = bannedList.filter((token) => text.includes(token));
    return { duplicateIds, foundBanned };
  }, FORBIDDEN_PROTOTYPE_COPY);

  expect(audit.duplicateIds, `Zero duplicate HTML IDs (${contextLabel})`).toEqual([]);
  expect(audit.foundBanned, `Zero legacy prototype copy (${contextLabel})`).toEqual([]);
}

test.describe('Full-Bleed Desktop Floating-Island Shell, Zero-Emoji UI & 3-Theme Lockstep Verification', () => {
  test('serves persisted reference HTML prototypes cleanly with zero runtime errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const resLegacy = await page.goto('reference/legacy-workspace-step2.html');
    expect(resLegacy?.status()).toBe(200);
    await expect(page.locator('#stageTeamTitle')).toHaveText('Marketing team');
    await expect(page.locator('#depthSortedLayer > g').first()).toBeVisible();

    const resBlueprint = await page.goto('reference/role-loadout-blueprints-v3.html', {
      waitUntil: 'load',
    });
    expect(resBlueprint?.status()).toBe(200);
    await expect(page.locator('#portraitGalleryGrid svg').first()).toBeVisible({ timeout: 15_000 });

    expect(errors).toEqual([]);
  });

  test('renders full-bleed 1440x900 desktop stage, asymmetric floating glass islands, keyboard shortcuts, and deterministic URL harness states', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42');

    // 1. Full-bleed edge-to-edge #stageViewport (zero picture-frame padding or TopHeader)
    const stageViewport = page.locator('#stageViewport');
    await expect(stageViewport).toHaveAttribute('data-viewport-mode', 'desktop');
    const stageBox = await stageViewport.boundingBox();
    expect(stageBox).not.toBeNull();
    expect(stageBox!.x).toBe(0);
    expect(stageBox!.y).toBe(0);
    expect(stageBox!.width).toBe(1440);
    expect(stageBox!.height).toBe(900);
    await expect(page.locator('#exploreHintPill')).toHaveCount(0);

    // 2. Asymmetric defaults: Zone-1 Squad drawer collapsed, Zone-3 Inspector open on Inspector tab
    const studioIsland = page.getByTestId('desktop-studio-island');
    const envIsland = page.getByTestId('desktop-environment-island');
    const inspectorDock = page.getByTestId('desktop-inspector-dock');
    const bottomDock = page.getByTestId('desktop-bottom-dock');

    await expect(studioIsland).toHaveAttribute('data-drawer-open', 'false');
    await expect(page.getByTestId('desktop-squad-drawer')).toHaveCount(0);
    await expect(page.locator('#stageTeamTitle')).toHaveText('Marketing team');
    await expect(page.locator('#activeAgentCountPill')).toHaveText('4 / 10');
    await expect(page.locator('#liveClock')).toHaveText('09:42');
    await expect(page.locator('#synergyDexBtnLabel')).toHaveText('Roles');

    await expect(envIsland).toHaveAttribute('data-build-open', 'false');
    await expect(inspectorDock).toHaveAttribute('data-inspector-open', 'true');
    await expect(inspectorDock).toHaveAttribute('data-inspector-tab', 'inspector');
    await expect(page.locator('#inspTitle')).toHaveText('Ara · AGENT 1');
    await expect(page.locator('#inspIcon svg[data-portrait-agent="ara"]')).toBeVisible();
    await expect(bottomDock).toBeVisible();
    await expect(page.getByTestId('quick-dispatch-bar')).toHaveCount(0);
    await expect(page.locator('#bottomAgentName')).toHaveCount(0);
    const initialDockBox = await bottomDock.boundingBox();
    expect(initialDockBox).not.toBeNull();
    expect(initialDockBox!.height).toBeLessThanOrEqual(52);
    expect(await bottomDock.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(page.getByTestId('command-target-squad')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('command-target-selected')).toContainText('@Ara');
    await expect(page.getByTestId('command-target-selected')).toHaveAttribute('aria-pressed', 'false');

    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'initial desktop shell');
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 default state');
    await assertZeroEmojiInRenderedDom(page, 'initial desktop shell');
    await assertZeroCjkInRenderedDom(page, 'initial desktop shell');

    // 3. Keyboard shortcuts `[` (Squad drawer) and `]` (Inspector dock), plus Help popover & Escape
    await page.keyboard.press('[');
    await expect(studioIsland).toHaveAttribute('data-drawer-open', 'true');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await expect(page.locator('#teamRoomsList')).toBeVisible();

    await page.keyboard.press(']');
    await expect(inspectorDock).toHaveAttribute('data-inspector-open', 'false');
    await expect(page.getByTestId('desktop-inspector-expand')).toBeVisible();

    await page.keyboard.press(']');
    await expect(inspectorDock).toHaveAttribute('data-inspector-open', 'true');

    // Verify `[` / `]` are ignored when typing inside editable elements or with modifiers
    await page.evaluate(() => {
      const input = document.createElement('input');
      document.body.appendChild(input);
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
      input.remove();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ']', ctrlKey: true, bubbles: true }));
    });
    await expect(studioIsland).toHaveAttribute('data-drawer-open', 'true');
    await expect(inspectorDock).toHaveAttribute('data-inspector-open', 'true');

    await page.getByTestId('desktop-help-toggle').click();
    await expect(page.getByTestId('desktop-help-popover')).toBeVisible();
    await expect(inspectorDock).toBeVisible();
    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'squad drawer + help + inspector open');
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 helpOpen + squadDrawer + inspectorOpen');

    await page.keyboard.press('Escape');
    await expect(studioIsland).toHaveAttribute('data-drawer-open', 'false');
    await expect(page.getByTestId('desktop-help-popover')).toHaveCount(0);

    // 4. Inspector <-> Roster switching via ViewSwitcherPopover
    await selectDesktopView(page, 'roster');
    await expect(inspectorDock).toHaveAttribute('data-inspector-tab', 'roster');
    await expect(page.locator('#activeRosterSidebar')).toBeVisible();
    await expect(page.getByTestId('open-manage-team-btn')).toBeVisible();

    await selectDesktopView(page, 'inspector');
    await expect(inspectorDock).toHaveAttribute('data-inspector-tab', 'inspector');
    await expect(page.locator('#loadoutSlotsGrid')).toBeVisible();

    // 5. Top-Right Space Edit + auto-yielding Inspector + Presets + Connected Modules + #roomPickerPopover splicing
    await page.getByTestId('desktop-space-edit-toggle').click();
    await expect(envIsland).toHaveAttribute('data-build-open', 'true');
    await expect(page.getByTestId('desktop-build-panel')).toBeVisible();
    await expect(page.locator('#editModeBanner')).toBeVisible();
    await expect(inspectorDock).toHaveCount(0);
    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'space edit build panel open');
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 buildOpen');

    // Also verify Help + Build simultaneously open in right column never overlap
    await page.getByTestId('desktop-help-toggle').click();
    await expect(page.getByTestId('desktop-help-popover')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 buildOpen + helpOpen');
    await page.getByTestId('desktop-help-toggle').click();

    await page.locator('#preset-lshape').click();
    await expect(page.locator('#activeRoomCountTag')).toHaveText('3 ROOMS');

    await page.getByTestId('module-swap-0-0').click();
    await expect(page.locator('#roomPickerPopover')).toBeVisible();
    await page.getByTestId('picker-room-focus').click();
    await expect(page.locator('#roomPickerPopover')).toHaveCount(0);
    await page.getByTestId('desktop-space-edit-done').click();
    await expect(envIsland).toHaveAttribute('data-build-open', 'false');
    await expect(inspectorDock).toBeVisible();
    await expect(inspectorDock).toHaveAttribute('data-inspector-open', 'true');
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 restored after Space Edit Done');

    // 6. Unified Bottom Command & Camera/Follow controls
    await page.getByTestId('desktop-follow-toggle').click();
    await expect(stageViewport).toHaveAttribute('data-follow-agent', 'true');
    await page.getByTestId('desktop-follow-toggle').click();
    await expect(stageViewport).toHaveAttribute('data-follow-agent', 'false');

    await page.getByTestId('desktop-zoom-detail').click();
    await expect(page.getByTestId('desktop-zoom-detail')).toContainText('140%');
    await page.getByTestId('desktop-zoom-in').click();
    await expect(page.getByTestId('desktop-zoom-detail')).toContainText('154%');
    await page.getByTestId('desktop-camera-reset').click();
    await expect(page.getByTestId('desktop-zoom-detail')).toContainText('102%');

    // 7. Deterministic URL harness states (?inspector=collapsed & ?tab=squads|build|agent|dex & ?slot=mcp)
    await page.goto('./?freeze=1&clock=09:42&inspector=collapsed');
    await expect(inspectorDock).toHaveAttribute('data-inspector-open', 'false');
    await expect(page.getByTestId('desktop-inspector-expand')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 ?inspector=collapsed');

    await page.goto('./?freeze=1&clock=09:42&tab=squads');
    await expect(studioIsland).toHaveAttribute('data-drawer-open', 'true');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 ?tab=squads');

    await page.goto('./?freeze=1&clock=09:42&splice=1&tab=build');
    await expect(envIsland).toHaveAttribute('data-build-open', 'true');
    await expect(page.getByTestId('desktop-build-panel')).toBeVisible();
    await expect(inspectorDock).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 ?splice=1&tab=build');

    await page.goto('./?freeze=1&clock=09:42&agent=kai&tab=agent');
    await expect(inspectorDock).toHaveAttribute('data-inspector-open', 'true');
    await expect(inspectorDock).toHaveAttribute('data-inspector-tab', 'inspector');
    await expect(page.locator('#inspTitle')).toHaveText('Kai · AGENT 6');

    await page.goto('./?freeze=1&clock=09:42&agent=zoe&slot=mcp');
    await expect(page.getByTestId('loadout-drawer-mcp')).toBeVisible();
    await assertZeroDuplicateIdsAndPrototypeCopy(page, '1440x900 ?slot=mcp');
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 ?slot=mcp');

    await page.goto('./?freeze=1&clock=09:42&tab=dex');
    await expect(page.locator('#roleCodexModal')).toBeVisible();
    await expect(page.locator('#roleCodexGrid')).toBeVisible();
    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'url harness tab=dex');
    await assertZeroEmojiInRenderedDom(page, 'url harness tab=dex');
    await assertZeroCjkInRenderedDom(page, 'url harness tab=dex');

    // 8. Repeat pairwise non-overlap checks at compact 1024x664 desktop breakpoint across all 3 states
    await page.setViewportSize({ width: 1024, height: 664 });
    await page.goto('./?freeze=1&clock=09:42');
    await expect(stageViewport).toHaveAttribute('data-viewport-mode', 'desktop');
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 default state');

    await page.getByTestId('desktop-help-toggle').click();
    await expect(page.getByTestId('desktop-help-popover')).toBeVisible();
    await expect(inspectorDock).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 helpOpen=true + inspectorOpen=true');

    await page.keyboard.press('[');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 squadDrawer + helpOpen + inspectorOpen');
    await page.keyboard.press('Escape');

    await page.getByTestId('desktop-space-edit-toggle').click();
    await expect(page.getByTestId('desktop-build-panel')).toBeVisible();
    await expect(inspectorDock).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 buildOpen=true');

    await page.getByTestId('desktop-help-toggle').click();
    await expect(page.getByTestId('desktop-help-popover')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 buildOpen=true + helpOpen=true');

    await page.getByTestId('desktop-space-edit-done').click();
    await expect(inspectorDock).toBeVisible();
    await expect(inspectorDock).toHaveAttribute('data-inspector-open', 'true');
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 restored after Space Edit Done');

    await page.goto('./?freeze=1&clock=09:42&splice=1&tab=build');
    await expect(page.getByTestId('desktop-build-panel')).toBeVisible();
    await expect(inspectorDock).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 ?splice=1&tab=build');

    expect(errors).toEqual([]);
  });

  test('supports theme switching, presets, Space Edit room splicing, Role Codex 5-tab reference, and click-stable walking', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./');

    // Open Space Edit panel on Top-Right island so Table Mode & Presets are visible
    await page.getByTestId('desktop-space-edit-toggle').click();
    await expect(page.locator('#editModeBanner')).toBeVisible();

    // 1. Theme switching updates body[data-theme] and table mode
    await page.locator('#themeBtn-daylight').click();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'daylight');
    await expect(page.locator('#holoModeLabel')).toHaveText('Table: Central Pillar');

    await page.locator('#themeBtn-watercolor').click();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'watercolor');

    await page.locator('#themeBtn-cyber').click();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'cyber');
    await expect(page.locator('#holoModeLabel')).toHaveText('Table: Magnetic Floating');

    // 2. Apply 6-room Campus preset
    await page.locator('#preset-mega').click();
    await expect(page.locator('#activeRoomCountTag')).toHaveText('6 ROOMS');

    // 3. Space Edit Mode: open visual Room Picker & snap a 7th module
    await page.locator('#snapGhostLayer .snap-slot').first().click();
    await expect(page.locator('#roomPickerPopover')).toBeVisible();
    await expect(page.locator('#pickerGrid button')).toHaveCount(6);
    await page.locator('#pickerGrid button').first().click();
    await expect(page.locator('#activeRoomCountTag')).toHaveText('7 ROOMS');
    await page.getByTestId('desktop-space-edit-toggle').click();

    // 4. Manage Team Modal (opened from Roster view in FloatingInspectorDock): deploy all 10 Ligne Claire agents
    await selectDesktopView(page, 'roster');
    await page.getByTestId('open-manage-team-btn').click();
    await expect(page.locator('#manageTeamModal')).toBeVisible();
    await page.getByRole('button', { name: /Deploy All 10 Agents/ }).click();
    await expect(page.locator('#activeAgentCountPill')).toHaveText('10 / 10');
    await page.locator('#manageTeamModal').getByRole('button', { name: 'Done' }).click();
    await selectDesktopView(page, 'inspector');

    // 5. Read-Only Role Codex Modal: cycle all 5 Role tabs and verify locked terminals, zero emoji, zero CJK
    await expect(page.getByTestId('desktop-dex-btn')).toContainText('Roles');
    await page.getByTestId('desktop-dex-btn').click();
    const roleCodexModal = page.locator('#roleCodexModal');
    await expect(roleCodexModal).toBeVisible();
    await expect(page.locator('#roleCodexGrid')).toBeVisible();

    const expectedRoleTerminals: ReadonlyArray<[string, string]> = [
      ['orchestrator', 'Dispatch Command Folio'],
      ['builder', 'Engineering Terminal'],
      ['strategist', 'RAG Telemetry Slate'],
      ['creator', 'Pro Creative Pad'],
      ['auditor', 'Diagnostic Audit Probe'],
    ];

    for (const [roleId, terminalLabel] of expectedRoleTerminals) {
      await roleCodexModal.getByTestId(`role-tab-${roleId}`).click();
      await expect(page.locator('#roleCodexGrid')).toContainText(terminalLabel);
      await assertZeroEmojiInRenderedDom(page, `Role Codex tab ${roleId}`);
      await assertZeroCjkInRenderedDom(page, `Role Codex tab ${roleId}`);
    }

    await roleCodexModal.getByRole('button', { name: 'Back to Office' }).click();
    await expect(roleCodexModal).toHaveCount(0);

    // 6. Dispatch agent to Coffee via Inspector grid & select another agent mid-walk
    await page.getByTestId('inspector-dispatch-coffee').click();
    await expect(page.locator('#toastIcon svg[data-portrait-agent="ara"]')).toBeAttached();
    await selectDesktopView(page, 'roster');
    await page.locator('#activeRosterSidebar').getByText('Miro').click();
    await selectDesktopView(page, 'inspector');
    await expect(page.locator('#inspTitle')).toContainText('Miro · AGENT 2');
    await expect(page.locator('#toastIcon svg[data-portrait-agent="miro"]')).toBeAttached();
  });

  test('enforces 5-Role locked Loadouts, MCP Module whitelists, seated desk deployments, and Hard Rule 11 non-overlap across 1440x900 & 1024x664', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. 1440x900: Zoe Creator dual-spec whitelist & Container Sandbox Pack isolation
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&agent=zoe');

    await expect(page.locator('#inspTitle')).toHaveText('Zoe · AGENT 5');
    await expect(page.locator('#inspModule')).toContainText('Creator · Product UI Designer');
    await expect(page.getByTestId('loadout-slot-primary')).toBeDisabled();
    await expect(page.getByTestId('loadout-slot-primary')).toContainText('Pro Creative Pad');
    await expect(page.getByTestId('loadout-slot-mcp')).toContainText('UI-Code Dual Bridge');
    await expect(page.getByTestId('loadout-slot-protocol')).toContainText('Draft Pin & Archive');

    // Open Slot 2 drawer via UI click
    await page.getByTestId('loadout-slot-mcp').click();
    const mcpDrawer = page.getByTestId('loadout-drawer-mcp');
    await expect(mcpDrawer).toBeVisible();
    const mcpOptions = mcpDrawer.locator('.loadout-mcp-option');
    await expect(mcpOptions).toHaveCount(8);

    // Verify UI-Code Dual Bridge is allowed + active (DUAL-SPEC)
    const stylusOpt = page.getByTestId('mcp-option-mcp_stylus_bridge');
    await expect(stylusOpt).toBeEnabled();
    await expect(stylusOpt).toHaveAttribute('data-locked', 'false');
    await expect(stylusOpt).toHaveAttribute('data-active', 'true');
    await expect(stylusOpt).toContainText('DUAL-SPEC');

    // Verify Container Sandbox Pack is disabled with visible curated lock reason
    const sandboxOpt = page.getByTestId('mcp-option-mcp_sandbox');
    await expect(sandboxOpt).toBeDisabled();
    await expect(sandboxOpt).toHaveAttribute('data-locked', 'true');
    const sandboxReason = page.getByTestId('mcp-lock-reason-mcp_sandbox');
    await expect(sandboxReason).toBeVisible();
    await expect(sandboxReason).toContainText('Content-safety isolation');

    // Dispatch/force click on disabled option changes nothing
    await sandboxOpt.dispatchEvent('click');
    await expect(page.getByTestId('loadout-slot-mcp')).toContainText('UI-Code Dual Bridge');

    // Hard Rule 11 pairwise boundingBox() non-overlap at 1440x900
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 inspector + Slot 2 drawer (UI click)');

    await page.getByTestId('desktop-help-toggle').click();
    await expect(page.getByTestId('desktop-help-popover')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 Slot 2 drawer + helpOpen');

    await page.keyboard.press('[');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 Slot 2 drawer + squadDrawer + helpOpen');

    // Scroll reachability of 8th MCP option inside #desktop-inspector-tabpanel
    const lastOption1440 = mcpOptions.nth(7);
    await lastOption1440.scrollIntoViewIfNeeded();
    await expect(lastOption1440).toBeVisible();
    const tabPanel1440Box = await page.locator('#desktop-inspector-tabpanel').boundingBox();
    const lastOpt1440Box = await lastOption1440.boundingBox();
    expect(tabPanel1440Box).not.toBeNull();
    expect(lastOpt1440Box).not.toBeNull();
    expect(lastOpt1440Box!.y).toBeGreaterThanOrEqual(tabPanel1440Box!.y - 1);
    expect(lastOpt1440Box!.y + lastOpt1440Box!.height).toBeLessThanOrEqual(
      tabPanel1440Box!.y + tabPanel1440Box!.height + 1,
    );
    await assertZeroDesktopSurfaceOverlap(
      page,
      '1440x900 Slot 2 drawer scrolled to 8th MCP option',
    );

    await page.keyboard.press('Escape');
    await page.getByTestId('desktop-space-edit-toggle').click();
    await expect(page.getByTestId('desktop-inspector-dock')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 buildOpen yields inspector');
    await page.getByTestId('desktop-space-edit-done').click();

    // 2. Role switching auto-migration: Luna Creator -> Auditor migrates all 3 slots
    await page.goto('./?freeze=1&clock=09:42&agent=luna');
    await expect(page.locator('#inspTitle')).toHaveText('Luna · AGENT 7');
    await expect(page.getByTestId('loadout-slot-primary')).toContainText('Pro Creative Pad');
    await expect(page.getByTestId('loadout-slot-mcp')).toContainText('Brand System Tube');
    await expect(page.getByTestId('loadout-slot-protocol')).toContainText('Creative Sector Pitch');

    await page.locator('#roleSelectorPills').getByTestId('role-tab-auditor').click();
    await expect(page.locator('#toastText')).toContainText('Luna assigned to Auditor');
    await expect(page.locator('#toastText')).toContainText('Auto-migrated');
    await expect(page.getByTestId('loadout-slot-primary')).toContainText('Diagnostic Audit Probe');
    await expect(page.getByTestId('loadout-slot-mcp')).toContainText('Adversarial Optics');
    await expect(page.getByTestId('loadout-slot-protocol')).toContainText(
      'Over-the-Shoulder Scan',
    );
    await assertZeroEmojiInRenderedDom(page, 'Luna migrated to Auditor');
    await assertZeroCjkInRenderedDom(page, 'Luna migrated to Auditor');

    // 3. Seated desk deployment: dispatch Kai to Workstation (`Desk`) via Inspector grid and verify desk-deployment-kai
    await page.goto('./?agent=kai');
    await page.getByTestId('inspector-dispatch-desk').click();
    const kaiDeployment = page.locator('#depthSortedLayer [data-testid="desk-deployment-kai"]');
    await expect(kaiDeployment).toBeVisible({ timeout: 10000 });
    await expect(kaiDeployment).toHaveAttribute('data-terminal', 'term_dev');
    await expect(kaiDeployment).toHaveAttribute('data-mcp', 'mcp_sandbox');

    // 4. Hard Rule 11 pairwise boundingBox() non-overlap at compact 1024x664 Desktop
    await page.setViewportSize({ width: 1024, height: 664 });
    await page.goto('./?freeze=1&clock=09:42&agent=zoe&slot=mcp');
    await expect(page.getByTestId('loadout-drawer-mcp')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 inspector + Slot 2 drawer (?slot=mcp)');

    // Toggle closed and reopen via UI click
    await page.getByTestId('loadout-slot-mcp').click();
    await expect(page.getByTestId('loadout-drawer-mcp')).toHaveCount(0);
    await page.getByTestId('loadout-slot-mcp').click();
    await expect(page.getByTestId('loadout-drawer-mcp')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 inspector + Slot 2 drawer (UI click)');

    await page.getByTestId('desktop-help-toggle').click();
    await expect(page.getByTestId('desktop-help-popover')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 Slot 2 drawer + helpOpen');

    await page.keyboard.press('[');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 Slot 2 drawer + squadDrawer + helpOpen');

    const lastOption1024 = page.getByTestId('loadout-drawer-mcp').locator('.loadout-mcp-option').nth(7);
    await lastOption1024.scrollIntoViewIfNeeded();
    await expect(lastOption1024).toBeVisible();
    const tabPanel1024Box = await page.locator('#desktop-inspector-tabpanel').boundingBox();
    const lastOpt1024Box = await lastOption1024.boundingBox();
    expect(tabPanel1024Box).not.toBeNull();
    expect(lastOpt1024Box).not.toBeNull();
    expect(lastOpt1024Box!.y).toBeGreaterThanOrEqual(tabPanel1024Box!.y - 1);
    expect(lastOpt1024Box!.y + lastOpt1024Box!.height).toBeLessThanOrEqual(
      tabPanel1024Box!.y + tabPanel1024Box!.height + 1,
    );
    expect(lastOpt1024Box!.y + lastOpt1024Box!.height).toBeLessThanOrEqual(664);
    await assertZeroDesktopSurfaceOverlap(
      page,
      '1024x664 Slot 2 drawer scrolled to 8th MCP option',
    );

    await page.getByTestId('desktop-space-edit-toggle').click();
    await expect(page.getByTestId('desktop-inspector-dock')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 buildOpen yields inspector');

    expect(errors).toEqual([]);
  });

  test('updates 2D FrontPortraitSvg and 2.5D isometric Agent sprites in lockstep across all 3 themes with zero emoji in rendered UI', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./');
    await assertZeroEmojiInRenderedDom(page, 'initial main view');

    // Verify Manage Team modal renders all 10 2D portraits and zero emojis, then deploy all 10 agents
    await selectDesktopView(page, 'roster');
    await page.getByTestId('open-manage-team-btn').click();
    await expect(page.locator('#manageTeamModal')).toBeVisible();
    await expect(page.locator('#manageRosterGrid svg[data-portrait-agent]')).toHaveCount(10);
    await assertZeroEmojiInRenderedDom(page, 'Manage Team modal');
    await page.getByRole('button', { name: /Deploy All 10 Agents/ }).click();
    await page.locator('#manageTeamModal').getByRole('button', { name: 'Done' }).click();
    await selectDesktopView(page, 'inspector');

    // Verify Role Codex modal & Space Edit Room Picker popover contain zero emojis
    await page.getByTestId('desktop-dex-btn').click();
    await expect(page.locator('#roleCodexModal')).toBeVisible();
    await assertZeroEmojiInRenderedDom(page, 'Role Codex modal');
    await assertZeroCjkInRenderedDom(page, 'Role Codex modal');
    await page.locator('#roleCodexModal').getByRole('button', { name: 'Back to Office' }).click();

    await page.getByTestId('desktop-space-edit-toggle').click();
    await page.locator('#snapGhostLayer .snap-slot').first().click();
    await expect(page.locator('#roomPickerPopover')).toBeVisible();
    await assertZeroEmojiInRenderedDom(page, 'Space Edit & Room Picker popover');
    await page.getByTestId('desktop-space-edit-toggle').click();

    // Ensure Ara is selected so Inspector (#inspIcon), Active Roster, bottom @Ara pill, and 2.5D sprite can be checked together
    await page.locator('#agentLabelLayer [data-agent="ara"]').click();
    await expect(page.locator('#inspTitle')).toHaveText('Ara · AGENT 1');

    const themeExpectations = [
      {
        theme: 'daylight',
        ringBg: '#eef2f7',
        ink: '#2a2421',
        araHair: '#e87a3d',
        expectHeadphones: false,
        expectBeret: false,
      },
      {
        theme: 'cyber',
        ringBg: '#262147',
        ink: '#141122',
        araHair: '#f27238',
        expectHeadphones: true,
        expectBeret: false,
      },
      {
        theme: 'watercolor',
        ringBg: '#efe6d5',
        ink: '#3b2e26',
        araHair: '#d96b38',
        expectHeadphones: false,
        expectBeret: false,
      },
    ] as const;

    for (const exp of themeExpectations) {
      await page.locator(`#themeBtn-${exp.theme}`).click();
      await expect(page.locator('body')).toHaveAttribute('data-theme', exp.theme);

      // 1. 2D FrontPortraitSvg in Inspector + Bottom @Agent pill + Active Roster tab update in lockstep
      const inspPortrait = page.locator('#inspIcon svg[data-portrait-agent="ara"]');
      await expect(inspPortrait).toHaveAttribute('data-theme', exp.theme);
      await expect(
        inspPortrait.locator(`rect[fill="${exp.ringBg}"][stroke="${exp.ink}"]`),
      ).toHaveCount(1);
      await expect(inspPortrait.locator(`path[fill="${exp.araHair}"]`)).toHaveCount(1);
      await expect(inspPortrait.locator('rect[fill="#22d3ee"]')).toHaveCount(
        exp.expectHeadphones ? 2 : 0,
      );
      await expect(inspPortrait.locator('path[fill="#d97757"]')).toHaveCount(
        exp.expectBeret ? 1 : 0,
      );

      await expect(
        page.locator('[data-testid="desktop-bottom-dock"] svg[data-portrait-agent="ara"]'),
      ).toHaveAttribute('data-theme', exp.theme);

      await selectDesktopView(page, 'roster');
      const rosterPortraits = page.locator('#activeRosterSidebar svg[data-portrait-agent]');
      await expect(rosterPortraits).toHaveCount(10);
      await expect(
        page.locator(`#activeRosterSidebar svg[data-portrait-agent][data-theme="${exp.theme}"]`),
      ).toHaveCount(10);
      await selectDesktopView(page, 'inspector');

      // 2. 2.5D Isometric AgentSprite on stage updates palette, ink & theme accessories in lockstep
      const araIsoSprite = page.locator('#depthSortedLayer .iso-agent[data-agent="ara"]');
      await expect(araIsoSprite).toBeVisible();
      expect(await araIsoSprite.locator(`[stroke="${exp.ink}"]`).count()).toBeGreaterThan(0);
      expect(await araIsoSprite.locator(`path[fill="${exp.araHair}"]`).count()).toBeGreaterThan(0);
      await expect(araIsoSprite.locator('ellipse[fill="#22d3ee"]')).toHaveCount(
        exp.expectHeadphones ? 1 : 0,
      );
      await expect(araIsoSprite.locator('path[fill="#d97757"]')).toHaveCount(
        exp.expectBeret ? 1 : 0,
      );

      // 3. Rendered document text remains strictly zero-emoji in every theme
      await assertZeroEmojiInRenderedDom(page, `theme: ${exp.theme}`);
    }
  });

  test('compacts Desktop top islands cleanly at 1024x664 with 59px landscape safe-area insets (>= 8px gap & zero overlap)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 664 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber');
    await page.addStyleTag({
      content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
    });

    await expect(page.locator('#stageViewport')).toHaveAttribute('data-viewport-mode', 'desktop');
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 + 59px insets default state');

    const studioBox = await page.getByTestId('desktop-studio-island').boundingBox();
    const envBarBox = await page.getByTestId('desktop-environment-bar').boundingBox();
    expect(studioBox).not.toBeNull();
    expect(envBarBox).not.toBeNull();
    const horizontalGap = envBarBox!.x - (studioBox!.x + studioBox!.width);
    expect(
      horizontalGap,
      `Horizontal gap between studio island and environment bar (${horizontalGap}px) >= 8px`,
    ).toBeGreaterThanOrEqual(8);

    const bottomDockMetrics = await page.evaluate(() => {
      const dock = document.querySelector(
        '[data-testid="desktop-bottom-dock"]',
      ) as HTMLElement | null;
      return {
        scrollWidth: dock?.scrollWidth ?? 0,
        clientWidth: dock?.clientWidth ?? 0,
      };
    });
    expect(bottomDockMetrics.scrollWidth).toBeLessThanOrEqual(bottomDockMetrics.clientWidth + 1);

    // Open Help, Squad drawer, and Inspector simultaneously with 59px insets
    await page.getByTestId('desktop-help-toggle').click();
    await expect(page.getByTestId('desktop-help-popover')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 + 59px insets helpOpen');

    await page.keyboard.press('[');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(
      page,
      '1024x664 + 59px insets squadDrawer + helpOpen + inspectorOpen',
    );

    // Verify icon-only compacted Space Edit & Roles buttons remain clickable and accessible
    await page.keyboard.press('Escape');
    await page.getByTestId('desktop-dex-btn').click();
    await expect(page.locator('#roleCodexModal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#roleCodexModal')).toHaveCount(0);

    await page.getByTestId('desktop-space-edit-toggle').click();
    await expect(page.getByTestId('desktop-build-panel')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 + 59px insets buildOpen');
  });

  test('renders Desktop ?debugViewport=1 pill without overlapping floating islands or squad drawer (--debug-pill-reserve)', async ({
    page,
  }) => {
    // 1. Standard 1440x900 Desktop with Squad drawer open
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&debugViewport=1');

    const pill = page.getByTestId('viewport-debug-pill');
    await expect(pill).toBeVisible();
    await expect(pill).toContainText('mode: desktop');
    await expect(pill).toContainText('inner: 1440x900');
    await expect(pill).toContainText('client: 1440x900');
    await expect(pill).toContainText('dvh: 900');
    await expect(pill).toContainText('app: 1440x900 (+0,0)');
    await expect(pill).toContainText('outer:');
    await assertZeroEmojiInRenderedDom(page, '1440x900 debugViewport=1');

    const reserve1440 = await page.evaluate(() =>
      document.documentElement.style.getPropertyValue('--debug-pill-reserve'),
    );
    expect(reserve1440).toBe('108px');
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 debugViewport=1 default');

    await page.keyboard.press('[');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 debugViewport=1 + squadDrawer open');

    // 2. Compact 1024x664 Desktop + 59px insets + Squad drawer + Help open
    await page.setViewportSize({ width: 1024, height: 664 });
    await page.addStyleTag({
      content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
    });
    await expect(pill).toContainText('inner: 1024x664');
    await page.getByTestId('desktop-help-toggle').click();
    await expect(page.getByTestId('desktop-help-popover')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(
      page,
      '1024x664 + 59px insets + debugViewport=1 + squadDrawer + helpOpen',
    );
  });

  test('clamps #roomPickerPopover strictly inside #root during Desktop WKWebView divergence (1120x664, vv 1080x664, offsetLeft 44)', async ({
    page,
  }) => {
    await installSimulatedVisualViewport(page, {
      width: 1080,
      height: 664,
      offsetLeft: 44,
      offsetTop: 0,
      scale: 1,
    });
    await page.setViewportSize({ width: 1120, height: 664 });
    await page.goto('./?freeze=1&clock=09:42&splice=1');

    await expect(page.locator('#stageViewport')).toHaveAttribute('data-viewport-mode', 'desktop');
    const rootBox = await page.locator('#root').boundingBox();
    expect(rootBox).not.toBeNull();
    expect(rootBox!.x).toBe(44);
    expect(rootBox!.width).toBe(1080);

    // Open Room Picker from right-side Connected Modules list (near right edge of #root)
    await page.getByTestId('module-swap-0-0').click();
    const pop = page.locator('#roomPickerPopover');
    await expect(pop).toBeVisible();

    const swapPopBox = await pop.boundingBox();
    expect(swapPopBox).not.toBeNull();
    expect(swapPopBox!.x).toBeGreaterThanOrEqual(rootBox!.x);
    expect(swapPopBox!.y).toBeGreaterThanOrEqual(rootBox!.y);
    expect(swapPopBox!.x + swapPopBox!.width).toBeLessThanOrEqual(rootBox!.x + rootBox!.width);
    expect(swapPopBox!.y + swapPopBox!.height).toBeLessThanOrEqual(rootBox!.y + rootBox!.height);

    // Close popover first so z-50 #roomPickerPopover does not intercept stage snap-slot clicks
    await pop.getByRole('button', { name: 'Close room picker' }).click();
    await expect(pop).toHaveCount(0);

    // Also open Room Picker from a stage snap slot and verify containment inside #root
    await page.locator('#snapGhostLayer .snap-slot').first().click();
    await expect(pop).toBeVisible();
    const snapPopBox = await pop.boundingBox();
    expect(snapPopBox).not.toBeNull();
    expect(snapPopBox!.x).toBeGreaterThanOrEqual(rootBox!.x);
    expect(snapPopBox!.y).toBeGreaterThanOrEqual(rootBox!.y);
    expect(snapPopBox!.x + snapPopBox!.width).toBeLessThanOrEqual(rootBox!.x + rootBox!.width);
    expect(snapPopBox!.y + snapPopBox!.height).toBeLessThanOrEqual(rootBox!.y + rootBox!.height);
    await pop.getByRole('button', { name: 'Close room picker' }).click();
    await expect(pop).toHaveCount(0);

    // Exit Space Edit, collapse right inspector so stage is unobstructed, and verify stage-relative #propTooltip stays inside #stageViewport & #root
    await page.getByTestId('desktop-space-edit-done').click();
    await page.keyboard.press(']');
    await page.locator('#depthSortedLayer .iso-agent[data-agent="ara"]').hover();
    const tooltip = page.locator('#propTooltip');
    await expect(tooltip).toBeVisible();
    const stageBox = await page.locator('#stageViewport').boundingBox();
    const tipBox = await tooltip.boundingBox();
    expect(stageBox).not.toBeNull();
    expect(tipBox).not.toBeNull();
    expect(tipBox!.x).toBeGreaterThanOrEqual(stageBox!.x + 7);
    expect(tipBox!.y).toBeGreaterThanOrEqual(stageBox!.y + 7);
    expect(tipBox!.x + tipBox!.width).toBeLessThanOrEqual(stageBox!.x + stageBox!.width - 7);
    expect(tipBox!.y + tipBox!.height).toBeLessThanOrEqual(stageBox!.y + stageBox!.height - 7);
  });

  test('guards bridge Room Modules across all deletion entry points on ?preset=lshape&splice=1 while allowing leaf deletion', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&preset=lshape&splice=1');

    await expect(page.locator('#activeRoomCountTag')).toHaveText('3 ROOMS');

    // 1. Stage remove badge (0,0) and sidebar module-remove-0-0 are bridge-locked; leaves (1,0) and (0,1) are unlocked
    const stageRemoveBridge = page.getByTestId('stage-remove-0-0');
    const stageRemoveLeaf = page.getByTestId('stage-remove-1-0');
    const sidebarRemoveBridge = page.getByTestId('module-remove-0-0');
    const sidebarRemoveLeaf = page.getByTestId('module-remove-1-0');

    await expect(stageRemoveBridge).toHaveAttribute('data-bridge-locked', 'true');
    await expect(stageRemoveBridge).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('bridge-lock-badge-0-0')).toBeVisible();
    await expect(stageRemoveLeaf).toHaveAttribute('data-bridge-locked', 'false');

    await expect(sidebarRemoveBridge).toBeDisabled();
    await expect(sidebarRemoveBridge).toHaveAttribute('data-bridge-locked', 'true');
    await expect(sidebarRemoveLeaf).toBeEnabled();

    // 2. Hovering bridge-locked stage badge reveals #propTooltip explanation
    await stageRemoveBridge.hover();
    await expect(page.locator('#propTooltip')).toBeVisible();
    await expect(page.locator('#propTooltip')).toContainText(
      'Bridge Room Module · Removing this module would split the Floorplan into unreachable islands',
    );

    // 3. Clicking bridge-locked stage badge keeps all 3 rooms and shows lock toast
    await stageRemoveBridge.click();
    await expect(page.locator('#activeRoomCountTag')).toHaveText('3 ROOMS');
    await expect(page.locator('#toastText')).toContainText('bridge Room Module');

    // 4. Room Picker popover on (0,0) disables #pickerDeleteBtn and shows inline muted note
    await page.getByTestId('module-swap-0-0').click();
    const pop = page.locator('#roomPickerPopover');
    await expect(pop).toBeVisible();
    await expect(page.locator('#pickerDeleteBtn')).toBeDisabled();
    await expect(page.locator('#pickerDeleteBtn')).toHaveAttribute('data-bridge-locked', 'true');
    await expect(page.getByTestId('picker-bridge-lock-note')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 lshape splice + roomPickerPopover');
    await pop.getByRole('button', { name: 'Close room picker' }).click();

    // Verify 1024x664 non-overlap with Space Edit bridge-locked badges + #roomPickerPopover inside #root
    await page.setViewportSize({ width: 1024, height: 664 });
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 lshape splice bridge badges');
    await page.getByTestId('module-swap-0-0').click();
    await expect(pop).toBeVisible();
    const popBox1024 = await pop.boundingBox();
    expect(popBox1024).not.toBeNull();
    expect(popBox1024!.x).toBeGreaterThanOrEqual(0);
    expect(popBox1024!.x + popBox1024!.width).toBeLessThanOrEqual(1024);
    expect(popBox1024!.y).toBeGreaterThanOrEqual(0);
    expect(popBox1024!.y + popBox1024!.height).toBeLessThanOrEqual(664);
    await pop.getByRole('button', { name: 'Close room picker' }).click();

    // 5. Leaf (1,0) deletes cleanly 3 -> 2
    await page.setViewportSize({ width: 1440, height: 900 });
    await stageRemoveLeaf.click();
    await expect(page.locator('#activeRoomCountTag')).toHaveText('2 ROOMS');
    await assertZeroEmojiInRenderedDom(page, 'lshape bridge lock & leaf deletion');
    await assertZeroCjkInRenderedDom(page, 'lshape bridge lock & leaf deletion');

    expect(errors).toEqual([]);
  });

  test('renders all 6 spatial interaction loops, capability fallback toasts, and Hard Rule 11 non-overlap at 1440x900 & 1024x664', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Loop 01: Seated Desk screen morphing (builder_sandbox -> builder_webhook -> dual_ui_code) with desk-deployment-kai preserved
    await page.goto('./?freeze=1&clock=09:42&loop=sandbox');
    const cmdDesk = page.locator('#depthSortedLayer [data-prop="cmd_desk"]');
    const kaiDeployment = page.locator('#depthSortedLayer [data-testid="desk-deployment-kai"]');
    await expect(cmdDesk).toHaveAttribute('data-screen-mode', 'builder_sandbox');
    await expect(cmdDesk).toHaveAttribute('data-side-dock', 'sandbox_rig');
    await expect(kaiDeployment).toBeVisible();
    await expect(kaiDeployment).toHaveAttribute('data-mcp', 'mcp_sandbox');

    await page.getByTestId('loadout-slot-mcp').click();
    await page.getByTestId('mcp-option-mcp_api').click();
    await expect(cmdDesk).toHaveAttribute('data-screen-mode', 'builder_webhook');
    await expect(cmdDesk).toHaveAttribute('data-side-dock', 'webhook_node');
    await expect(kaiDeployment).toBeVisible();
    await expect(kaiDeployment).toHaveAttribute('data-mcp', 'mcp_api');

    await page.getByTestId('loadout-slot-mcp').click();
    await page.getByTestId('mcp-option-mcp_stylus_bridge').click();
    await expect(cmdDesk).toHaveAttribute('data-screen-mode', 'dual_ui_code');
    await expect(cmdDesk).toHaveAttribute('data-side-dock', 'stylus_pad');
    await expect(kaiDeployment).toBeVisible();
    await expect(kaiDeployment).toHaveAttribute('data-mcp', 'mcp_stylus_bridge');

    // 2. Loop 02: Version D Paired Slipstream Portal relay via Inspector button & ?loop=relay&freeze=1
    await page.getByTestId('inspector-relay-dossier-btn').click();
    await expect(page.getByTestId('smart-transfer-portal').first()).toBeVisible();
    await expect(page.locator('#depthSortedLayer [data-relay-label="Build Dossier"]').first()).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 Inspector with Relay Dossier active');

    await page.goto('./?freeze=1&clock=09:42&loop=relay');
    await expect(page.getByTestId('smart-transfer-portal').first()).toBeVisible();
    await expect(page.locator('#depthSortedLayer [data-relay-label="Research Dossier"]').first()).toBeVisible();

    // 3. Loop 03: Holo Roundtable Consensus sectors & elevated prism
    await page.goto('./?freeze=1&clock=09:42&loop=consensus');
    await expect(page.getByTestId('holo-consensus-prism')).toBeVisible();
    await expect(page.getByTestId('holo-consensus-prism')).toHaveAttribute(
      'data-consensus-roles',
      'orchestrator,strategist,creator',
    );
    await expect(page.locator('[data-consensus-sector="orchestrator"]')).toBeVisible();
    await expect(page.locator('[data-consensus-sector="strategist"]')).toBeVisible();
    await expect(page.locator('[data-consensus-sector="creator"]')).toBeVisible();

    // 4. Loop 04: Unified AeroProbeOrbSvg QA Scan with Ace (?loop=qa) AND reassigned Auditor (Luna -> Auditor)
    await page.goto('./?freeze=1&clock=09:42&loop=qa');
    await expect(page.getByTestId('aero-probe-orb').first()).toBeVisible();
    await expect(page.getByTestId('aero-probe-verdict').first()).toContainText('QA PASS');

    // Reassign Luna -> Auditor on live stage and dispatch to occupied desk via Inspector grid -> non-evicting QA scan
    await page.goto('./?agent=luna');
    await page.locator('#roleSelectorPills').getByTestId('role-tab-auditor').click();
    await page.getByTestId('inspector-dispatch-desk').click();
    await expect(page.getByTestId('aero-probe-verdict').first()).toBeVisible({
      timeout: 10000,
    });

    // 5. Loop 05 & 06: Execution Fields + OutputOutboxStation (?preset=mega&loop=all) + foreground stage badge dedup & non-overlap across daylight + cyber
    const assertForegroundBadgesClearOnLoopAll = async (theme: 'daylight' | 'cyber') => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`./?freeze=1&clock=09:42&theme=${theme}&preset=mega&loop=all`);

      await expect(page.getByTestId('execution-field-focus-0-2')).toHaveAttribute(
        'data-field-active',
        'true',
      );
      await expect(page.getByTestId('execution-field-maker-2-0')).toHaveAttribute(
        'data-field-active',
        'true',
      );
      await expect(page.getByTestId('execution-field-lounge-1-1')).toHaveAttribute(
        'data-field-active',
        'true',
      );

      // Strictly 1 FUZZ RIG pill and 1 LIVE RAG pill, both inside #stageBadgeForegroundLayer
      await expect(page.locator('#isoSvg text', { hasText: 'FUZZ RIG' })).toHaveCount(1);
      await expect(page.getByTestId('arcade-prop-fuzz-badge')).toHaveCount(0);
      await expect(page.getByTestId('arcade-fuzz-readout')).toHaveCount(1);
      await expect(
        page.locator('#stageBadgeForegroundLayer [data-testid="arcade-fuzz-readout"]'),
      ).toHaveCount(1);
      await expect(page.getByTestId('arcade-fuzz-readout')).toContainText('FUZZ RIG · 99.6% SAFE');

      await expect(page.getByTestId('whiteboard-live-rag-badge')).toHaveCount(1);
      await expect(
        page.locator('#stageBadgeForegroundLayer [data-testid="whiteboard-live-rag-badge"]'),
      ).toHaveCount(1);

      const outboxStation = page.getByTestId('output-outbox-station');
      await expect(outboxStation).toBeVisible();
      await expect(outboxStation).toHaveAttribute('data-output-count', '8');
      await expect(outboxStation).toContainText('OUTPUT #8');
      await expect(outboxStation).toContainText('Verified Archive');

      for (const vp of [
        { width: 1440, height: 900 },
        { width: 1024, height: 664 },
      ]) {
        await page.setViewportSize(vp);
        const label = `${vp.width}x${vp.height} ${theme} mega ?loop=all`;
        await assertZeroDesktopSurfaceOverlap(page, label);

        const stageRects: SurfaceRect[] = [];
        for (const tid of [
          'arcade-fuzz-readout',
          'output-outbox-station',
          'whiteboard-live-rag-badge',
        ] as const) {
          const box = await page.getByTestId(tid).boundingBox();
          expect(box, `${tid} has boundingBox (${label})`).not.toBeNull();
          stageRects.push({ id: tid, ...box! });
        }

        // Permanent solo idle bubbles are retired in Version D; check active foreground overlays instead
        await expect(page.locator('#isoSvg [data-agent-bubble]')).toHaveCount(0);
        const calloutLocs = page.locator(
          '#stageHtmlOverlayLayer [data-testid^="stage-conversation-callout-"], #stageHtmlOverlayLayer [data-testid="stage-conversation-caption"]',
        );
        const calloutCount = await calloutLocs.count();
        for (let b = 0; b < calloutCount; b++) {
          const loc = calloutLocs.nth(b);
          if (!(await loc.isVisible())) continue;
          const tid = (await loc.getAttribute('data-testid')) || `callout-${b}`;
          const bBox = await loc.boundingBox();
          if (bBox) {
            stageRects.push({ id: tid, ...bBox });
          }
        }

        for (let i = 0; i < stageRects.length; i++) {
          for (let j = i + 1; j < stageRects.length; j++) {
            expect(
              rectsOverlap(stageRects[i], stageRects[j]),
              `Expected zero stage overlap between ${stageRects[i].id} and ${stageRects[j].id} (${label})`,
            ).toBe(false);
          }
        }
      }

      await assertZeroEmojiInRenderedDom(page, `${theme} mega ?loop=all`);
      await assertZeroCjkInRenderedDom(page, `${theme} mega ?loop=all`);
    };

    await assertForegroundBadgesClearOnLoopAll('daylight');
    await assertForegroundBadgesClearOnLoopAll('cyber');

    // Also verify inspector-cyber (Remi presenting at board_solo with retired solo AgentBubble) has zero LIVE RAG overlap
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&agent=kai&tab=agent&detent=half');
    await expect(page.getByTestId('whiteboard-live-rag-badge')).toHaveCount(1);
    await expect(page.getByTestId('agent-bubble-remi')).toHaveCount(0);
    const liveRagInspectorBox = await page.getByTestId('whiteboard-live-rag-badge').boundingBox();
    const remiAgentBox = await page.getByTestId('stage-agent-remi').boundingBox();
    expect(liveRagInspectorBox).not.toBeNull();
    expect(remiAgentBox).not.toBeNull();
    expect(
      rectsOverlap(
        { id: 'whiteboard-live-rag-badge', ...liveRagInspectorBox! },
        { id: 'stage-agent-remi', ...remiAgentBox! },
      ),
      'Expected zero overlap between whiteboard-live-rag-badge and stage-agent-remi on inspector-cyber',
    ).toBe(false);

    // Compact lshape inspector-dispatch-arcade fallback to Command Desk with hint toast
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&preset=lshape');
    await page.getByTestId('inspector-dispatch-arcade').click();
    await expect(page.locator('#toastText')).toContainText('Arcade & Supply not on Floorplan');
    await expect(page.locator('#toastText')).toContainText('Command Desk');

    expect(errors).toEqual([]);
  });

  test('executes full Step 3 @Agent prompt -> Thread relay & QA PASS -> camera-tracked Approval Gate -> Review Draft -> Approve & Publish -> OUTPUT #9 flow', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?preset=mega');

    // 1. Open agent switcher popover, select @Miro, submit prompt
    await page.getByTestId('command-agent-switcher-btn').click();
    const agentPopover = page.getByTestId('command-agent-popover');
    await expect(agentPopover).toBeVisible();
    await expect(agentPopover.getByTestId('mention-option-squad')).toHaveCount(0);
    await expect(agentPopover.locator('[data-testid^="scenario-option-"]')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 command-agent-popover open');

    await page.getByTestId('mention-option-miro').click();
    await expect(agentPopover).toHaveCount(0);
    await expect(page.getByTestId('command-target-selected')).toContainText('@Miro');
    await expect(page.getByTestId('command-target-selected')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('command-target-squad')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#inspTitle')).toContainText('Miro');

    await page
      .getByTestId('command-prompt-input')
      .fill('Draft Q4 enterprise launch copy with conversion metrics');
    await page.getByTestId('command-submit-btn').click();

    // 2. Observe Thread stream: BottomStudioDeck opens on submit with From -> To Dossier relay + QA PASS + Approval Gate pause
    const inspectorDock = page.getByTestId('desktop-inspector-dock');
    await expect(page.getByTestId('bottom-studio-deck')).toBeVisible();
    const threadPanel = page.getByTestId('workflow-thread-panel');
    await expect(threadPanel).toBeVisible();

    const gateCard = page.getByTestId('approval-gate-card');
    await expect(gateCard).toBeVisible({ timeout: 15000 });
    await expect(gateCard).toHaveAttribute('data-agent-id', 'miro');
    await expect(page.getByTestId('approval-gate-qa-badge')).toContainText('QA PASS');
    await expect(page.locator('#stageHtmlOverlayLayer [data-testid="approval-gate-card"]')).toHaveCount(1);

    await expect(threadPanel.locator('[data-event-type="dossier.relayed"]')).toContainText('From');
    await expect(threadPanel.locator('[data-event-type="dossier.relayed"]')).toContainText('To');
    await expect(threadPanel.locator('[data-verdict="PASS"]')).toBeVisible();

    // Suppresses Miro's SVG AgentBubble while NEEDS YOU card is open
    await expect(page.getByTestId('agent-bubble-miro')).toHaveCount(0);

    // 3. Verify approval-gate-card tracks camera pan & zoom via getScreenCTM() while staying inside #stageViewport
    const boxInitial = await gateCard.boundingBox();
    expect(boxInitial).not.toBeNull();

    // Collapse right inspector so Miro has wide horizontal travel room during camera pan check
    await page.getByTestId('desktop-inspector-collapse').click();
    const boxCollapsed = await gateCard.boundingBox();
    expect(boxCollapsed).not.toBeNull();

    await page.evaluate(() => {
      const vp = document.getElementById('stageViewport')!;
      vp.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'mouse',
          clientX: 600,
          clientY: 450,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 1,
          pointerType: 'mouse',
          clientX: 460,
          clientY: 510,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 1,
          pointerType: 'mouse',
          clientX: 460,
          clientY: 510,
          bubbles: true,
        }),
      );
    });

    const boxAfterPan = await gateCard.boundingBox();
    expect(boxAfterPan).not.toBeNull();
    expect(
      boxAfterPan!.x !== boxCollapsed!.x || boxAfterPan!.y !== boxCollapsed!.y,
      'approval-gate-card boundingBox updates dynamically on camera pan',
    ).toBe(true);
    expect(boxAfterPan!.x).toBeGreaterThanOrEqual(0);
    expect(boxAfterPan!.y).toBeGreaterThanOrEqual(0);
    expect(boxAfterPan!.x + boxAfterPan!.width).toBeLessThanOrEqual(1440);
    expect(boxAfterPan!.y + boxAfterPan!.height).toBeLessThanOrEqual(900);

    await page.getByTestId('desktop-zoom-in').click();
    const boxAfterZoom = await gateCard.boundingBox();
    expect(boxAfterZoom).not.toBeNull();
    expect(boxAfterZoom!.x).toBeGreaterThanOrEqual(0);
    expect(boxAfterZoom!.x + boxAfterZoom!.width).toBeLessThanOrEqual(1440);
    await page.getByTestId('desktop-camera-reset').click();

    // 4. Click Review Draft -> opens Outputs tab with pending draft Markdown preview
    await page.getByTestId('approval-gate-review-btn').click();
    await expect(inspectorDock).toHaveAttribute('data-inspector-open', 'true');
    await expect(inspectorDock).toHaveAttribute('data-inspector-tab', 'outputs');
    await expect(page.getByTestId('outputs-pending-draft-card')).toBeVisible();
    await expect(page.getByTestId('safe-markdown-preview').first()).toContainText(
      'Draft Q4 enterprise launch copy',
    );

    // 5. Click Approve & Publish -> seals OUTPUT #9 in Outputs tab & updates Output Outbox on stage
    await page.getByTestId('approval-gate-approve-btn').click();
    await expect(gateCard).toHaveCount(0, { timeout: 10000 });
    const out9 = page.getByTestId('output-entry-9');
    await expect(out9).toBeVisible({ timeout: 10000 });
    await expect(out9).toContainText('OUTPUT #9');
    await expect(page.getByTestId('output-destination-9')).toContainText(
      'Output Outbox (Arcade & Supply)',
    );
    await expect(page.getByTestId('output-outbox-station')).toHaveAttribute(
      'data-output-count',
      '9',
    );
    await expect(page.getByTestId('output-outbox-station')).toContainText('OUTPUT #9');

    await assertZeroEmojiInRenderedDom(page, 'completed Step 3 workflow');
    await assertZeroCjkInRenderedDom(page, 'completed Step 3 workflow');
    expect(errors).toEqual([]);
  });

  test('replays real issue-4.jsonl Software Factory sprint (REVISE -> PASS, Miro Strategist, Leo Auditor) and enforces Hard Rule 11 non-overlap across 1440x900 & 1024x664', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Factory Sprint Replay (?scenario=factory4): REVISE -> PASS + FACTORY_SPRINT_LOADOUTS + Restore Studio Loadouts
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(
      './?freeze=1&clock=09:42&theme=daylight&preset=mega&agent=leo&scenario=factory4&panel=thread',
    );

    const threadPanel = page.getByTestId('workflow-thread-panel');
    await expect(threadPanel).toBeVisible();
    await expect(threadPanel.locator('[data-verdict="REVISE"]')).toHaveCount(1);
    await expect(threadPanel.locator('[data-verdict="PASS"]')).toHaveCount(1);
    await expect(threadPanel).toContainText('PR #25');

    // Verify Miro is Strategist and Leo is Auditor during Factory Sprint Replay
    await selectDesktopView(page, 'roster');
    await expect(page.getByTestId('roster-agent-miro')).toContainText('Strategist');
    await expect(page.getByTestId('roster-agent-leo')).toContainText('Auditor');

    await selectDesktopView(page, 'thread');
    await expect(page.getByTestId('restore-studio-loadouts-btn')).toHaveCount(0);

    // Settle the awaiting Approval Gate on factory4 -> then switching Squad restores default Studio Loadouts internally
    await page.getByTestId('approval-gate-approve-btn').click();
    await expect(page.getByTestId('approval-gate-card')).toHaveCount(0, { timeout: 10_000 });
    await page.getByTestId('desktop-squad-toggle').click();
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await page.getByTestId('squad-card-lead').click();

    await selectDesktopView(page, 'roster');
    await expect(page.getByTestId('roster-agent-miro')).toContainText('Creator');
    await expect(page.getByTestId('roster-agent-leo')).toContainText('Orchestrator');

    // 2. Hard Rule 11 & Stage Foreground Badge Pairwise Non-Overlap across 1440x900 & 1024x664 (+59px insets & ?debugViewport=1)
    for (const theme of ['daylight', 'cyber'] as const) {
      for (const vp of [
        { width: 1440, height: 900 },
        { width: 1024, height: 664 },
      ]) {
        await page.setViewportSize(vp);
        await page.goto(
          `./?freeze=1&clock=09:42&theme=${theme}&preset=mega&scenario=hitl&panel=thread&debugViewport=1`,
        );

        const baseLabel = `${vp.width}x${vp.height} ${theme} ?scenario=hitl`;
        await expect(page.getByTestId('approval-gate-card')).toBeVisible();
        await expect(page.getByTestId('agent-bubble-miro')).toHaveCount(0);
        await assertZeroDesktopSurfaceOverlap(page, `${baseLabel} default`);

        // Stage foreground badge + Approval Gate card + active [data-agent-bubble] pairwise non-overlap
        const stageSurfaceRects: SurfaceRect[] = [];
        for (const tid of [
          'approval-gate-card',
          'arcade-fuzz-readout',
          'whiteboard-live-rag-badge',
          'output-outbox-station',
        ] as const) {
          const loc = page.getByTestId(tid);
          if ((await loc.count()) > 0 && (await loc.isVisible())) {
            const b = await loc.boundingBox();
            expect(b, `${tid} boundingBox (${baseLabel})`).not.toBeNull();
            stageSurfaceRects.push({ id: tid, ...b! });
          }
        }

        // Solo agent bubbles are retired; collect any visible foreground conversation overlays for stage non-overlap
        await expect(page.locator('#isoSvg [data-agent-bubble]')).toHaveCount(0);
        const calloutLocs = page.locator(
          '#stageHtmlOverlayLayer [data-testid^="stage-conversation-callout-"], #stageHtmlOverlayLayer [data-testid="stage-conversation-caption"]',
        );
        const calloutCount = await calloutLocs.count();
        for (let idx = 0; idx < calloutCount; idx++) {
          const cLoc = calloutLocs.nth(idx);
          if (!(await cLoc.isVisible())) continue;
          const cid = (await cLoc.getAttribute('data-testid')) || `callout-${idx}`;
          const cRect = await cLoc.boundingBox();
          if (cRect) {
            stageSurfaceRects.push({ id: cid, ...cRect });
          }
        }

        for (let i = 0; i < stageSurfaceRects.length; i++) {
          for (let j = i + 1; j < stageSurfaceRects.length; j++) {
            expect(
              rectsOverlap(stageSurfaceRects[i], stageSurfaceRects[j]),
              `Zero stage overlap between ${stageSurfaceRects[i].id} and ${stageSurfaceRects[j].id} (${baseLabel})`,
            ).toBe(false);
          }
        }

        // Close BottomStudioDeck to test BottomCommandDock popovers (command-presets-popover & command-agent-popover) alongside debugViewport=1
        await page.keyboard.press('t');
        await expect(page.getByTestId('bottom-studio-deck')).toHaveCount(0);
        await page.getByTestId('command-presets-btn').click();
        await expect(page.getByTestId('command-presets-popover')).toBeVisible();
        await assertZeroDesktopSurfaceOverlap(page, `${baseLabel} + command-presets-popover`);

        await page.getByTestId('command-agent-switcher-btn').click();
        await expect(page.getByTestId('command-presets-popover')).toHaveCount(0);
        await expect(page.getByTestId('command-agent-popover')).toBeVisible();
        await assertZeroDesktopSurfaceOverlap(page, `${baseLabel} + command-agent-popover`);

        // Opening Squad drawer auto-closes command-agent-popover and keeps approval-gate-card clear
        await page.keyboard.press('[');
        await expect(page.getByTestId('command-agent-popover')).toHaveCount(0);
        await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
        await page.getByTestId('desktop-help-toggle').click();
        await expect(page.getByTestId('desktop-help-popover')).toBeVisible();
        await assertZeroDesktopSurfaceOverlap(
          page,
          `${baseLabel} + squadDrawer + helpOpen`,
        );

        // At 1024x664, also verify single-row dock, split popovers, and Outputs tab under 59px horizontal safe-area insets
        if (vp.width === 1024) {
          await page.addStyleTag({
            content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
          });
          await selectDesktopView(page, 'outputs');
          await expect(page.getByTestId('workflow-outputs-panel')).toBeVisible();
          const dock1024 = page.getByTestId('desktop-bottom-dock');
          const box1024 = await dock1024.boundingBox();
          expect(box1024).not.toBeNull();
          expect(box1024!.height).toBeLessThanOrEqual(52);
          expect(await dock1024.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
          await assertZeroDesktopSurfaceOverlap(
            page,
            `${baseLabel} + 59px insets + squadDrawer + helpOpen + Outputs`,
          );

          await page.getByTestId('command-presets-btn').click();
          await expect(page.getByTestId('command-presets-popover')).toBeVisible();
          await assertZeroDesktopSurfaceOverlap(
            page,
            `${baseLabel} + 59px insets + command-presets-popover`,
          );
          await page.getByTestId('command-agent-switcher-btn').click();
          await expect(page.getByTestId('command-agent-popover')).toBeVisible();
          await assertZeroDesktopSurfaceOverlap(
            page,
            `${baseLabel} + 59px insets + command-agent-popover`,
          );
          await page.keyboard.press('Escape');
        }

        await assertZeroEmojiInRenderedDom(page, baseLabel);
        await assertZeroCjkInRenderedDom(page, baseLabel);

        // Verify ?splice=1 on idle unbound studio keeps desktop-build-panel open with zero overlap
        await page.goto(
          `./?freeze=1&clock=09:42&theme=${theme}&preset=mega&splice=1`,
        );
        await expect(page.getByTestId('desktop-build-panel')).toBeVisible();
        await assertZeroDesktopSurfaceOverlap(
          page,
          `${vp.width}x${vp.height} ${theme} ?splice=1 unbound`,
        );

        // Verify ?splice=1&scenario=hitl locks desktop-build-panel on bound active Thread while approval-gate-card & presets remain unobstructed
        await page.goto(
          `./?freeze=1&clock=09:42&theme=${theme}&preset=mega&splice=1&scenario=hitl`,
        );
        await expect(page.getByTestId('desktop-build-panel')).toHaveCount(0);
        await expect(page.getByTestId('desktop-space-edit-toggle')).toBeDisabled();
        await expect(page.getByTestId('approval-gate-card')).toBeVisible();
        await assertZeroDesktopSurfaceOverlap(
          page,
          `${vp.width}x${vp.height} ${theme} ?splice=1&scenario=hitl locked build`,
        );

        // Opening command-presets-popover while bound live Thread is authoritative has zero overlap
        await page.getByTestId('command-presets-btn').click();
        await expect(page.getByTestId('command-presets-popover')).toBeVisible();
        await expect(page.getByTestId('desktop-build-panel')).toHaveCount(0);
        await assertZeroDesktopSurfaceOverlap(
          page,
          `${vp.width}x${vp.height} ${theme} command-presets-popover after splice lock`,
        );
      }
    }

    expect(errors).toEqual([]);
  });

  test('syncs body[data-viewport-mode], single meta[name="theme-color"], and pairwise boundingBox non-overlap across 1440x900, 1024x664, and 390x844', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const themeExpectations = [
      {
        theme: 'daylight',
        metaHex: '#ffffff',
        desktopBodyRgb: 'rgb(230, 232, 236)',
        solidRgb: 'rgb(255, 255, 255)',
      },
      {
        theme: 'cyber',
        metaHex: '#141126',
        desktopBodyRgb: 'rgb(9, 8, 20)',
        solidRgb: 'rgb(20, 17, 38)',
      },
      {
        theme: 'watercolor',
        metaHex: '#fffcf6',
        desktopBodyRgb: 'rgb(227, 221, 208)',
        solidRgb: 'rgb(255, 252, 246)',
      },
    ] as const;

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber');

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 664 },
    ] as const) {
      await page.setViewportSize(vp);
      for (const exp of themeExpectations) {
        await page.locator(`#themeBtn-${exp.theme}`).click();
        await expect(page.locator('body')).toHaveAttribute('data-theme', exp.theme);
        await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'desktop');
        await expect(page.getByTestId('desktop-shell')).toBeVisible();

        const desktopState = await page.evaluate(() => {
          const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
          return {
            metaCount: metas.length,
            metaContent: metas[0]?.getAttribute('content') ?? null,
            bodyBg: getComputedStyle(document.body).backgroundColor,
            docScrollW: document.documentElement.scrollWidth,
            docClientW: document.documentElement.clientWidth,
          };
        });
        expect(desktopState.metaCount).toBe(1);
        expect(desktopState.metaContent).toBe(exp.metaHex);
        expect(desktopState.bodyBg).toBe(exp.desktopBodyRgb);
        expect(desktopState.docScrollW).toBeLessThanOrEqual(desktopState.docClientW);

        await assertZeroDesktopSurfaceOverlap(page, `WS3 ${vp.width}x${vp.height} ${exp.theme}`);
      }
    }

    // Bidirectional 1024x664 <-> 390x844 shell & surface divergence
    await page.setViewportSize({ width: 1024, height: 664 });
    await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'desktop');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 pre-mobile divergence');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'mobile');
    await expect(page.getByTestId('mobile-shell')).toBeVisible();
    await expect(page.getByTestId('desktop-shell')).toHaveCount(0);

    for (const exp of themeExpectations) {
      await page.locator(`#themeBtn-${exp.theme}`).click();
      const mobileState = await page.evaluate(() => {
        const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
        const dock = document.querySelector('[data-testid="mobile-dock"]') as HTMLElement | null;
        return {
          metaCount: metas.length,
          metaContent: metas[0]?.getAttribute('content') ?? null,
          bodyBg: getComputedStyle(document.body).backgroundColor,
          dockBg: dock ? getComputedStyle(dock).backgroundColor : null,
          docScrollW: document.documentElement.scrollWidth,
          docClientW: document.documentElement.clientWidth,
        };
      });
      expect(mobileState.metaCount).toBe(1);
      expect(mobileState.metaContent).toBe(exp.metaHex);
      expect(mobileState.bodyBg).toBe(exp.solidRgb);
      expect(mobileState.dockBg).toBe(exp.solidRgb);
      expect(mobileState.docScrollW).toBeLessThanOrEqual(mobileState.docClientW);

      const topBarBox = await page.getByTestId('mobile-top-bar').boundingBox();
      const sheetBox = await page.getByTestId('snap-sheet').boundingBox();
      const dockBox = await page.getByTestId('mobile-dock').boundingBox();
      expect(topBarBox).not.toBeNull();
      expect(sheetBox).not.toBeNull();
      expect(dockBox).not.toBeNull();
      expect(
        rectsOverlap(
          { id: 'mobile-top-bar', ...topBarBox! },
          { id: 'mobile-dock', ...dockBox! },
        ),
      ).toBe(false);
      expect(topBarBox!.y + topBarBox!.height).toBeLessThanOrEqual(dockBox!.y + 1);
      expect(dockBox!.x).toBeGreaterThanOrEqual(0);
      expect(dockBox!.x + dockBox!.width).toBeLessThanOrEqual(390);
      expect(dockBox!.y + dockBox!.height).toBeLessThanOrEqual(844);
    }

    // Cross back 390x844 -> 1024x664 desktop
    await page.setViewportSize({ width: 1024, height: 664 });
    await expect(page.locator('body')).toHaveAttribute('data-viewport-mode', 'desktop');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();
    await expect(page.getByTestId('mobile-shell')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
      'rgb(227, 221, 208)',
    );
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 post-mobile return');

    expect(errors).toEqual([]);
  });

  test('exposes all Factory Sprint Replays dynamically in scrollable CommandBarComposer across 1440x900 & 1024x664 and executes Issue #5 PR #26 replay', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const expectedScenarioTestIds = discoverExpectedScenarioOptionTestIds();

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 664 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('./?preset=mega');
      await page.getByTestId('command-presets-btn').click();
      const popover = page.getByTestId('command-presets-popover');
      await expect(popover).toBeVisible();
      await expect(popover.locator('[data-testid^="mention-option-"]')).toHaveCount(0);
      await assertZeroDesktopSurfaceOverlap(page, `${vp.width}x${vp.height} dynamic replay popover open`);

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
    }

    // Run Issue #5 replay on 1440x900 through PR #26 Gate 2 -> OUTPUT #9
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?preset=mega');
    await page.getByTestId('command-presets-btn').click();
    const issue5Btn = page.getByTestId('scenario-option-factory_issue_5');
    await issue5Btn.scrollIntoViewIfNeeded();
    await issue5Btn.click();

    const gateCard = page.getByTestId('approval-gate-card');
    await expect(gateCard).toBeVisible({ timeout: 15_000 });
    const threadPanel = page.getByTestId('workflow-thread-panel');
    await expect(threadPanel.locator('[data-verdict="REVISE"]')).toHaveCount(1);
    await expect(threadPanel.locator('[data-verdict="PASS"]')).toHaveCount(1);
    await expect(threadPanel).toContainText('PR #26');

    await page.getByTestId('approval-gate-approve-btn').click();
    await expect(gateCard).toHaveCount(0, { timeout: 10_000 });
    await selectDesktopView(page, 'outputs');
    const out9 = page.getByTestId('output-entry-9');
    await expect(out9).toBeVisible({ timeout: 10_000 });
    await expect(out9).toContainText('PR #26');
    await expect(out9).toContainText('0010-issue-5-step3-runtime-and-hitl-loop.md');

    await selectDesktopView(page, 'thread');
    await expect(page.getByTestId('restore-studio-loadouts-btn')).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('enforces single-row dock height, 1-click @Squad/@Agent toggle, bi-directional sync, layered Escape focus return, and 5-station Inspector grid', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&preset=mega');

    await expect(page.getByTestId('quick-dispatch-bar')).toHaveCount(0);
    await expect(page.getByTestId('command-mention-btn')).toHaveCount(0);
    await expect(page.getByTestId('command-mention-popover')).toHaveCount(0);

    const dock = page.getByTestId('desktop-bottom-dock');
    const dockBox = await dock.boundingBox();
    expect(dockBox).not.toBeNull();
    expect(dockBox!.height).toBeLessThanOrEqual(52);
    expect(await dock.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

    const squadBtn = page.getByTestId('command-target-squad');
    const selectedBtn = page.getByTestId('command-target-selected');
    const switcherBtn = page.getByTestId('command-agent-switcher-btn');
    const presetsBtn = page.getByTestId('command-presets-btn');
    const promptInput = page.getByTestId('command-prompt-input');

    // 1-click toggle updates aria-pressed without opening menus, stealing editor focus, or starting a run
    await expect(squadBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(selectedBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(selectedBtn).toContainText('@Ara');

    await selectedBtn.click();
    await expect(selectedBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(squadBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('command-agent-popover')).toHaveCount(0);
    await expect(page.getByTestId('command-presets-popover')).toHaveCount(0);
    expect(
      await promptInput.evaluate((el) => document.activeElement === el),
    ).toBe(false);
    await expect(page.getByTestId('desktop-inspector-dock')).toHaveAttribute('data-inspector-tab', 'inspector');

    // Bi-directional sync: selecting Agent via Roster updates both Inspector & target in @Agent mode, while @Squad preserves @Squad
    await selectDesktopView(page, 'roster');
    await page.locator('#activeRosterSidebar').getByText('Miro').click();
    await expect(selectedBtn).toContainText('@Miro');
    await expect(selectedBtn).toHaveAttribute('aria-pressed', 'true');

    await squadBtn.click();
    await expect(squadBtn).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#activeRosterSidebar').getByText('Luna').click();
    await expect(selectedBtn).toContainText('@Luna');
    await expect(squadBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(selectedBtn).toHaveAttribute('aria-pressed', 'false');

    await selectDesktopView(page, 'inspector');

    // Keyboard & layered Escape: open drawer first, open popover with Enter/Space, first Escape closes ONLY popover & restores trigger focus, second closes drawer
    await page.keyboard.press('[');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();

    await presetsBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('command-presets-popover')).toBeVisible();
    await expect(page.getByTestId('desktop-squad-drawer')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-presets-popover')).toHaveCount(0);
    expect(await presetsBtn.evaluate((el) => document.activeElement === el)).toBe(true);

    await switcherBtn.focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('command-agent-popover')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-agent-popover')).toHaveCount(0);
    expect(await switcherBtn.evaluate((el) => document.activeElement === el)).toBe(true);

    // Inspector 5-station grid on real-Arcade layout
    const grid = page.getByTestId('inspector-dispatch-grid');
    await expect(grid).toBeVisible();
    for (const st of ['desk', 'coffee', 'board', 'sofa', 'arcade'] as const) {
      await expect(page.getByTestId(`inspector-dispatch-${st}`)).toBeEnabled();
    }
    await page.getByTestId('inspector-dispatch-arcade').click();
    await expect(page.locator('#toastText')).not.toContainText('not on Floorplan');

    // Compact @container assertions at 1024x664
    await page.setViewportSize({ width: 1024, height: 664 });
    const box1024 = await dock.boundingBox();
    expect(box1024).not.toBeNull();
    expect(box1024!.height).toBeLessThanOrEqual(52);
    expect(await dock.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

    expect(errors).toEqual([]);
  });

  test('installs shared WKWebView visualViewport shim on both BrowserContext and Page with resize/scroll + quiet controls', async ({
    browser,
    page,
  }) => {
    const context = await browser.newContext({ viewport: { width: 871, height: 547 } });
    try {
      await installSimulatedVisualViewport(context, {
        width: 669,
        height: 547,
        offsetLeft: 4,
        pageLeft: 40,
      });
      const ctxPage = await context.newPage();
      await ctxPage.goto('./?freeze=1&clock=09:42&theme=cyber&debugViewport=1');
      await expect(ctxPage.locator('body')).toHaveAttribute('data-viewport-mode', 'mobile');

      const initialResult = await ctxPage.evaluate(() => {
        const vv = window.visualViewport!;
        const events: string[] = [];
        const onResize = () => events.push('listener:resize');
        const onScroll = () => events.push('listener:scroll');
        vv.addEventListener('resize', onResize);
        vv.addEventListener('scroll', onScroll);
        vv.onresize = () => events.push('prop:resize');
        vv.onscroll = () => events.push('prop:scroll');

        window.__nasSetSimulatedVisualViewport?.({ offsetTop: 14 });
        const afterDefaultEvents = [...events];
        const snapshotAfterDefault = {
          width: vv.width,
          height: vv.height,
          offsetLeft: vv.offsetLeft,
          pageLeft: vv.pageLeft,
          offsetTop: vv.offsetTop,
          pageTop: vv.pageTop,
        };

        events.length = 0;
        window.__nasSetSimulatedVisualViewport?.(
          { width: 700, pageLeft: 55 },
          { emitEvents: false },
        );
        const afterQuietEvents = [...events];

        vv.removeEventListener('resize', onResize);
        window.__nasSetSimulatedVisualViewport?.({ scale: 1.25 });
        const afterRemovalEvents = [...events];

        return {
          snapshotAfterDefault,
          afterDefaultEvents,
          afterQuietEvents,
          afterRemovalEvents,
          finalWidth: vv.width,
          finalPageLeft: vv.pageLeft,
          finalScale: vv.scale,
        };
      });

      expect(initialResult.snapshotAfterDefault).toEqual({
        width: 669,
        height: 547,
        offsetLeft: 4,
        pageLeft: 40,
        offsetTop: 14,
        pageTop: 14,
      });
      expect(initialResult.afterDefaultEvents).toEqual([
        'listener:resize',
        'prop:resize',
        'listener:scroll',
        'prop:scroll',
      ]);
      expect(initialResult.afterQuietEvents).toEqual([]);
      expect(initialResult.afterRemovalEvents).toEqual([
        'prop:resize',
        'listener:scroll',
        'prop:scroll',
      ]);
      expect(initialResult.finalWidth).toBe(700);
      expect(initialResult.finalPageLeft).toBe(55);
      expect(initialResult.finalScale).toBe(1.25);
    } finally {
      await context.close();
    }

    // Also verify Page-level installation + setSimulatedVisualViewport wrapper
    await installSimulatedVisualViewport(page, { width: 669, height: 547 });
    await page.setViewportSize({ width: 871, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&debugViewport=1');
    await setSimulatedVisualViewport(page, { width: 669, height: 749, scale: 1 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-height')))
      .toBe('749px');
  });

  test('verifies Parallel Thread concurrency, Spatial Choreography Replay (Remi -> Miro), 42%/100% spotlight, interrupt Jump, and Outputs Provenance on Desktop (1440x900 & 1024x664 + 59px inset)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Parallel Concurrency & Pinned Ordering (?scenario=parallel&panel=thread&freeze=1)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&scenario=parallel&panel=thread');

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
      await expect(page.getByTestId(`active-now-elapsed-${agentId}`)).toBeVisible();
      await expect(page.getByTestId(`active-now-progress-${agentId}`)).toBeVisible();
    }

    // Clicking an active row focuses the real Agent in Live without starting replay
    await page.getByTestId('active-now-row-zoe').click();
    await expect(page.locator('#inspTitle')).toContainText('Zoe');
    await expect(page.getByTestId('stage-replay-pill')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 ?scenario=parallel&panel=thread');
    await assertZeroDuplicateIdsAndPrototypeCopy(page, '1440x900 parallel thread');
    await page.keyboard.press('t');
    await expect(page.getByTestId('command-target-selected')).toContainText('@Zoe');

    // 2. Remi -> Miro Spatial Choreography Replay (?replay=4&freeze=1&panel=thread)
    await page.goto('./?freeze=1&clock=09:42&replay=4&panel=thread');

    const bottomDeck = page.getByTestId('bottom-studio-deck');
    await expect(bottomDeck).toBeVisible();
    await expect(page.getByTestId('stage-replay-pill')).toHaveCount(0);
    await expect(page.getByTestId('stage-replay-speed-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('workflow-thread-panel')).toContainText('Remi');
    await expect(page.getByTestId('workflow-thread-panel')).toContainText('Miro');
    await assertStageMemoryLensContainment(page, '1440x900 ?replay=4');

    // Physical carried context carrier (Remi strategist -> spec_dossier) + footstep chevrons + 42%/100% spotlight contrast
    await expect(
      page.locator('[data-testid="glyph-context-carrier"][data-carrier-kind="spec_dossier"]'),
    ).toBeVisible();
    await expect(page.getByTestId('glyph-replay-chevrons')).toBeVisible();

    const spotlightContrast = await page.evaluate(() => {
      const dimmedFloor = document.querySelector(
        '#floorSlabLayer [data-spotlight-dimmed="true"]',
      ) as HTMLElement | null;
      const focusedFloor = document.querySelector(
        '#floorSlabLayer [data-spotlight-dimmed="false"]',
      ) as HTMLElement | null;
      const dimmedAgent = document.querySelector(
        '#depthSortedLayer .iso-agent[data-spotlight-dimmed="true"]',
      ) as HTMLElement | null;
      const focusedAgent = document.querySelector(
        '#depthSortedLayer .iso-agent[data-spotlight-dimmed="false"]',
      ) as HTMLElement | null;
      return {
        dimmedFloorOpacity: dimmedFloor ? getComputedStyle(dimmedFloor).opacity : null,
        focusedFloorOpacity: focusedFloor ? getComputedStyle(focusedFloor).opacity : null,
        dimmedAgentOpacity: dimmedAgent ? getComputedStyle(dimmedAgent).opacity : null,
        focusedAgentOpacity: focusedAgent ? getComputedStyle(focusedAgent).opacity : null,
      };
    });
    expect(Number(spotlightContrast.dimmedFloorOpacity)).toBeCloseTo(0.42, 2);
    expect(Number(spotlightContrast.focusedFloorOpacity)).toBe(1);
    expect(Number(spotlightContrast.dimmedAgentOpacity)).toBeCloseTo(0.42, 2);
    expect(Number(spotlightContrast.focusedAgentOpacity)).toBe(1);

    // Speed toggles (0.5x / 2x / 3x / 4x / 1x), scrubber seek to end hold (Play Again), restart, and Escape exit
    for (const sp of ['0.5', '2', '3', '4', '1']) {
      await page.getByTestId(`stage-replay-speed-${sp}`).click();
      await expect(page.getByTestId(`stage-replay-speed-${sp}`)).toHaveAttribute('aria-pressed', 'true');
    }

    const legacyScrubber = page.getByTestId('timeline-legacy-scrubber');
    if ((await legacyScrubber.count()) > 0 && (await legacyScrubber.isVisible())) {
      await legacyScrubber.fill('1');
    } else {
      const scroller = page.getByTestId('timeline-track-scroller');
      await scroller.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
      });
      const ruler = page.getByTestId('timeline-ruler');
      const rulerBox = await ruler.boundingBox();
      const scrollerBox = await scroller.boundingBox();
      expect(rulerBox).not.toBeNull();
      expect(scrollerBox).not.toBeNull();
      const targetX = Math.min(
        rulerBox!.x + rulerBox!.width - 1,
        scrollerBox!.x + scrollerBox!.width - 2,
      );
      await page.mouse.click(targetX, rulerBox!.y + rulerBox!.height * 0.5);
    }
    await expect(page.getByTestId('stage-replay-toggle')).toHaveText('Play');
    await expect(page.getByTestId('stage-replay-restart')).toBeVisible();

    await page.getByTestId('stage-replay-restart').click();
    await expect(page.getByTestId('stage-replay-toggle')).toHaveText('Pause');

    // Non-overlap across 1440x900 and 1024x664 (+ 59px horizontal safe-area insets + Squad open)
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 ?replay=4 inspectorOpen');
    await page.setViewportSize({ width: 1024, height: 664 });
    await page.addStyleTag({
      content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
    });
    await assertStageMemoryLensContainment(page, '1024x664 + 59px insets ?replay=4');
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 + 59px insets ?replay=4 inspectorOpen');

    // Seek to end at 1024x664 + 59px inset so Play Again is mounted alongside all 5 speed buttons (0.5x..4x)
    const compactScrubber = page.getByTestId('timeline-legacy-scrubber');
    if ((await compactScrubber.count()) > 0 && (await compactScrubber.isVisible())) {
      await compactScrubber.fill('1');
    } else {
      const compactScroller = page.getByTestId('timeline-track-scroller');
      await compactScroller.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
      });
      const compactRuler = page.getByTestId('timeline-ruler');
      const compactRulerBox = await compactRuler.boundingBox();
      const compactScrollerBox = await compactScroller.boundingBox();
      if (compactRulerBox && compactScrollerBox) {
        const compactTargetX = Math.min(
          compactRulerBox.x + compactRulerBox.width - 1,
          compactScrollerBox.x + compactScrollerBox.width - 2,
        );
        await page.mouse.click(compactTargetX, compactRulerBox.y + compactRulerBox.height * 0.5);
      }
    }
    await expect(page.getByTestId('stage-replay-restart')).toBeVisible();
    const headerLayout = await page.evaluate(() => {
      const header = document.querySelector<HTMLElement>('[data-testid="bottom-studio-deck-header"]');
      if (!header) return null;
      const hb = header.getBoundingClientRect();
      const controls = Array.from(
        header.querySelectorAll<HTMLElement>('.workbench-header__right button, [data-testid="workbench-timecode"]'),
      )
        .filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            testId: el.getAttribute('data-testid') ?? el.textContent?.trim() ?? 'ctrl',
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
          };
        });
      return {
        scrollWidth: header.scrollWidth,
        clientWidth: header.clientWidth,
        headerLeft: hb.left,
        headerRight: hb.right,
        controls,
      };
    });
    expect(headerLayout).not.toBeNull();
    expect(headerLayout!.scrollWidth).toBeLessThanOrEqual(headerLayout!.clientWidth + 1);
    for (const ctrl of headerLayout!.controls) {
      expect(ctrl.left, `${ctrl.testId} left inside header`).toBeGreaterThanOrEqual(headerLayout!.headerLeft - 0.5);
      expect(ctrl.right, `${ctrl.testId} right inside header`).toBeLessThanOrEqual(headerLayout!.headerRight + 0.5);
    }
    for (let i = 0; i < headerLayout!.controls.length; i++) {
      for (let j = i + 1; j < headerLayout!.controls.length; j++) {
        const a = headerLayout!.controls[i];
        const b = headerLayout!.controls[j];
        const xOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const yOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        const areaOverlap = xOverlap > 0.5 && yOverlap > 0.5 ? xOverlap * yOverlap : 0;
        expect(areaOverlap, `${a.testId} vs ${b.testId} zero overlap`).toBe(0);
      }
    }
    await page.getByTestId('stage-replay-restart').click();

    await page.keyboard.press('[');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(
      page,
      '1024x664 + 59px insets ?replay=4 squadOpen + inspectorOpen',
    );

    // First Escape exits Replay ONLY while keeping Inspector open
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stage-replay-pill')).toHaveCount(0);
    await expect(page.getByTestId('stage-memory-lens')).toHaveCount(0);
    await expect(page.getByTestId('desktop-inspector-collapse')).toBeVisible();

    // 3. Interrupt Banner during Replay + Jump to Live (?scenario=hitl&replay=1)
    for (const vp of [
      { width: 1440, height: 900, inset: false },
      { width: 1024, height: 664, inset: true },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('./?freeze=1&clock=09:42&scenario=hitl&replay=1');
      if (vp.inset) {
        await page.addStyleTag({
          content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
        });
      }
      await expect(page.getByTestId('bottom-studio-deck')).toBeVisible();
      await expect(page.getByTestId('stage-replay-jump-gate')).toBeVisible();
      await expect(page.getByTestId('stage-replay-jump-gate')).toContainText('Needs Approval');
      await expect(page.getByTestId('approval-gate-card')).toHaveCount(0);
      await assertStageMemoryLensContainment(page, `${vp.width}x${vp.height} ?scenario=hitl&replay=1`);
      await assertZeroDesktopSurfaceOverlap(
        page,
        `${vp.width}x${vp.height}${vp.inset ? ' + 59px insets' : ''} ?scenario=hitl&replay=1`,
      );
    }

    // Jump to Live navigates to pending gate WITHOUT auto-approving it
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('stage-replay-jump-gate').click();
    await expect(page.getByTestId('stage-replay-jump-gate')).toHaveCount(0);
    await expect(page.getByTestId('approval-gate-card')).toBeVisible();

    // 4. Approve pending gate -> single Output #9 + Provenance Strip + Seed Output #8 Exclusion + View Run in Thread across new run
    await selectDesktopView(page, 'outputs');
    await expect(page.getByTestId('output-entry-8')).toBeVisible();
    await expect(page.getByTestId('output-provenance-strip-8')).toHaveCount(0);
    await expect(page.getByTestId('output-replay-sealing-8')).toHaveCount(0);
    await expect(page.getByTestId('output-view-run-8')).toHaveCount(0);

    await page.getByTestId('outputs-approve-btn').click();
    const out9 = page.getByTestId('output-entry-9');
    await expect(out9).toBeVisible();
    await expect(page.getByTestId('output-provenance-strip-9')).toBeVisible();
    await expect(page.getByTestId('output-provenance-station-9')).toBeVisible();
    await expect(page.getByTestId('output-replay-sealing-9')).toBeVisible();
    await expect(page.getByTestId('output-view-run-9')).toBeVisible();

    // Replay Sealing mounts Timeline workbench + Carried Output Case without duplicating outputs
    await page.getByTestId('output-replay-sealing-9').click();
    await expect(page.getByTestId('bottom-studio-deck')).toBeVisible();
    await expect(page.getByTestId('glyph-carried-output')).toBeVisible();
    await expect(page.locator('[data-testid^="output-entry-"]')).toHaveCount(2);
    await expect(page.getByTestId('output-entry-9')).toBeVisible();
    await expect(page.getByTestId('output-entry-10')).toHaveCount(0);
    await page.getByTestId('view-switcher-trigger').click();
    await expect(page.getByTestId('view-switcher-option-outputs')).toContainText('2');
    await page.keyboard.press('Escape');
    await page.getByTestId('stage-replay-return-live').click();
    await expect(page.getByTestId('stage-replay-return-live')).toHaveCount(0);

    // Start another run, then click View Run in Thread on Output #9 -> restores original run's retained cards
    await page.keyboard.press('t');
    await page.getByTestId('command-presets-btn').click();
    await page.getByTestId('scenario-option-full_stack_feature').click();
    await selectDesktopView(page, 'outputs');
    await page.getByTestId('output-view-run-9').click();

    await expect(page.getByTestId('workflow-thread-panel')).toBeVisible();
    await expect(page.getByTestId('thread-return-active-run-btn')).toBeVisible();
    await expect(
      page.locator('[data-testid^="thread-entry-"][data-highlighted="true"]').first(),
    ).toBeVisible();

    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #31 full pass');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #31 full pass');
    expect(errors).toEqual([]);
  });

  test('Fix 3: prevents Active Now setInterval churn during live ?scenario=parallel and preserves elapsed across Thread tab switch', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.addInitScript(() => {
      const origSet = window.setInterval.bind(window);
      const origClear = window.clearInterval.bind(window);
      let nextTrackId = 0;
      const active1000 = new Map<number, boolean>();
      const metrics = { created1000: 0, cleared1000: 0 };
      const nativeToTrack = new Map<number, number>();

      (window as unknown as Record<string, unknown>).__nasIntervalStats = () => ({
        created1000: metrics.created1000,
        cleared1000: metrics.cleared1000,
        active1000: active1000.size,
      });

      window.setInterval = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
        const nativeId = origSet(handler, timeout, ...args);
        if (timeout === 1000) {
          const trackId = ++nextTrackId;
          metrics.created1000 += 1;
          active1000.set(trackId, true);
          nativeToTrack.set(nativeId, trackId);
        }
        return nativeId;
      }) as typeof window.setInterval;

      window.clearInterval = ((id?: number) => {
        if (typeof id === 'number') {
          const trackId = nativeToTrack.get(id);
          if (trackId !== undefined && active1000.has(trackId)) {
            active1000.delete(trackId);
            metrics.cleared1000 += 1;
            nativeToTrack.delete(id);
          }
        }
        origClear(id);
      }) as typeof window.clearInterval;
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?scenario=parallel&panel=thread');

    const elapsedLoc = page.getByTestId('active-now-elapsed-kai');
    await expect(elapsedLoc).toBeVisible();

    const parseElapsedSec = (text: string | null): number => {
      const m = /^(\d{2}):(\d{2})$/.exec((text || '').trim());
      if (!m) return -1;
      return Number(m[1]) * 60 + Number(m[2]);
    };

    // Wait for at least 1 real 1s live tick without interval storm
    await expect
      .poll(async () => parseElapsedSec(await elapsedLoc.textContent()), { timeout: 3500 })
      .toBeGreaterThanOrEqual(1);

    const beforeSwitchStats = await page.evaluate(() =>
      (
        window as unknown as {
          __nasIntervalStats: () => { created1000: number; cleared1000: number; active1000: number };
        }
      ).__nasIntervalStats(),
    );
    expect(beforeSwitchStats.created1000).toBe(1);
    expect(beforeSwitchStats.active1000).toBe(1);

    // Toggle Thread subview OFF (unmounting Thread) -> active 1s interval cleans up immediately
    await page.getByTestId('timeline-thread-toggle').click();
    await expect(elapsedLoc).toHaveCount(0);
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            (
              window as unknown as {
                __nasIntervalStats: () => {
                  created1000: number;
                  cleared1000: number;
                  active1000: number;
                };
              }
            ).__nasIntervalStats().active1000,
          ),
        { timeout: 2000 },
      )
      .toBe(0);

    // Toggle Thread subview back ON while Kai is still active -> elapsed preserves monotonic progress (never resets to 00:00)
    await page.getByTestId('timeline-thread-toggle').click();
    await expect(elapsedLoc).toBeVisible();
    expect(parseElapsedSec(await elapsedLoc.textContent())).toBeGreaterThanOrEqual(1);

    const afterReturnStats = await page.evaluate(() =>
      (
        window as unknown as {
          __nasIntervalStats: () => { created1000: number; cleared1000: number; active1000: number };
        }
      ).__nasIntervalStats(),
    );
    expect(afterReturnStats.created1000).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  });

  test('Issue #41 Desktop: bound Thread cast isolation, 1-click continuous player modes, Option 1A confirmation & Hard Rule 11 non-overlap across 1440x900 and 1024x664 (+59px insets)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Bound Factory Thread (?thread=factory-14 -> 5 Agents; switch to ?factory-23 -> 4 Agents, Build/Roster locked)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&panel=thread');

    await expect(page.getByTestId('squad-thread-select')).toBeVisible();
    await expect(page.getByTestId('squad-thread-select').locator('option')).toHaveCount(6);
    await expect(page.getByTestId('stage-agent-zoe')).toHaveCount(1);
    await expect(page.getByTestId('desktop-space-edit-toggle')).toBeDisabled();

    await selectDesktopView(page, 'roster');
    await expect(page.getByTestId('roster-agent-miro')).toContainText('Strategist');
    await expect(page.getByTestId('roster-agent-leo')).toContainText('Auditor');
    await expect(page.getByTestId('open-manage-team-btn')).toBeDisabled();

    // Switch via selector to factory-23 (4-Agent cast without Zoe)
    await selectDesktopView(page, 'thread');
    await page.getByTestId('squad-thread-select').selectOption('factory-23');
    await expect(page.getByTestId('stage-agent-zoe')).toHaveCount(0);
    for (const activeId of ['ara', 'miro', 'kai', 'leo'] as const) {
      await expect(page.getByTestId(`stage-agent-${activeId}`)).toHaveCount(1);
    }

    // 2. 1-click settled Thread card activation + mode/step controls across 1440x900 & 1024x664 (+59px insets)
    await page.getByTestId('squad-thread-select').selectOption('factory-14');
    const firstCardTrigger = page.locator('[data-testid^="thread-card-activate-"]').first();
    await expect(firstCardTrigger).toBeVisible();
    await firstCardTrigger.click();

    await expect(page.getByTestId('bottom-studio-deck')).toBeVisible();
    await expect(page.getByTestId('stage-replay-pill')).toHaveCount(0);
    await expect(page.getByTestId('stage-replay-mode-flow')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('stage-replay-prev-btn')).toBeVisible();
    await expect(page.getByTestId('stage-replay-next-btn')).toBeVisible();

    await page.getByTestId('stage-replay-mode-single').click();
    await expect(page.getByTestId('stage-replay-mode-single')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('stage-replay-mode-loop').click();
    await expect(page.getByTestId('stage-replay-mode-loop')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('stage-replay-mode-flow').click();
    await expect(page.getByTestId('stage-replay-mode-flow')).toHaveAttribute('aria-pressed', 'true');

    await assertZeroDesktopSurfaceOverlap(page, 'Issue #41 1440x900 factory-14 flow replay');

    // Active replay Squad switch shows exact "Exit active replay and switch Squad?" copy & Escape closes confirmation first
    await page.getByTestId('desktop-squad-toggle').click();
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await page.getByTestId('squad-card-mkt').click();
    const replayConfirm = page.getByTestId('squad-switch-confirmation');
    await expect(replayConfirm).toBeVisible();
    await expect(replayConfirm).toContainText('Exit active replay and switch Squad?');
    await page.keyboard.press('Escape');
    await expect(replayConfirm).toHaveCount(0);
    await expect(page.getByTestId('bottom-studio-deck')).toBeVisible();

    // Verify 1024x664 (+59px safe-area insets) replay Pill non-overlap & 6-card container containment
    await page.setViewportSize({ width: 1024, height: 664 });
    await page.goto(
      './?freeze=1&clock=09:42&theme=daylight&thread=factory-14&panel=thread&replay=1',
    );
    await page.addStyleTag({
      content: ':root { --safe-area-left: 59px !important; --safe-area-right: 59px !important; }',
    });
    await assertZeroDesktopSurfaceOverlap(page, 'Issue #41 1024x664 +59px insets factory-14 replay');

    // 3. Live Gate Option 1A confirmation + Cancel + Confirm -> background-gate-chip non-overlap -> 1-click return
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=hitl&panel=thread');
    await page.getByTestId('desktop-squad-toggle').click();
    const drawer = page.getByTestId('desktop-squad-drawer');
    await expect(drawer).toBeVisible();
    await page.getByTestId('squad-card-factory').click();

    const gateConfirm = page.getByTestId('squad-switch-confirmation');
    await expect(gateConfirm).toBeVisible();
    await expect(gateConfirm).toContainText('Switch Squad? Live work will continue.');

    const drawerBox = await drawer.boundingBox();
    const confirmBox = await gateConfirm.boundingBox();
    expect(drawerBox).not.toBeNull();
    expect(confirmBox).not.toBeNull();
    expect(confirmBox!.x).toBeGreaterThanOrEqual(drawerBox!.x - 1);
    expect(confirmBox!.x + confirmBox!.width).toBeLessThanOrEqual(drawerBox!.x + drawerBox!.width + 1);
    expect(confirmBox!.y).toBeGreaterThanOrEqual(drawerBox!.y - 1);
    expect(confirmBox!.y + confirmBox!.height).toBeLessThanOrEqual(drawerBox!.y + drawerBox!.height + 1);

    await page.getByTestId('squad-switch-cancel-btn').click();
    await expect(gateConfirm).toHaveCount(0);
    await expect(page.getByTestId('approval-gate-card')).toBeVisible();

    await page.getByTestId('squad-card-factory').click();
    await page.getByTestId('squad-switch-confirm-btn').click();
    await expect(page.getByTestId('background-gate-chip')).toBeVisible();
    await expect(page.getByTestId('approval-gate-card')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, 'Issue #41 1440x900 background-gate-chip active');

    await page.getByTestId('background-gate-chip').click();
    await expect(page.getByTestId('background-gate-chip')).toHaveCount(0);
    await expect(page.getByTestId('approval-gate-card')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Issue #41 Revision 1 Desktop negative regressions: active/completed bound locks, zero bystander Luna, cross-context Gate suppression & composer lock', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=hitl&panel=roster');

    // Active live bound Thread locks Space Edit & excludes bystander Luna from stage + Roster
    await expect(page.getByTestId('desktop-space-edit-toggle')).toBeDisabled();
    await expect(page.getByTestId('approval-gate-card')).toBeVisible();
    await expect(page.getByTestId('stage-agent-miro')).toBeVisible();
    await expect(page.getByTestId('stage-agent-luna')).toHaveCount(0);
    await expect(page.getByTestId('roster-agent-luna')).toHaveCount(0);

    // Switch to recorded factory-14 while live Gate remains active on 'mkt'
    await page.getByTestId('desktop-squad-toggle').click();
    await page.getByTestId('squad-card-factory').click();
    await page.getByTestId('squad-switch-confirm-btn').click();

    await expect(page.getByTestId('approval-gate-card')).toHaveCount(0);
    await expect(page.getByTestId('background-gate-chip')).toBeVisible();
    await expect(page.getByTestId('stage-agent-zoe')).toBeVisible();

    // Command composer width is reclaimed as compact + Prompt button when viewing historical Squad
    await expect(page.getByTestId('desktop-reclaim-prompt-btn')).toBeVisible();
    await expect(page.getByTestId('command-prompt-input')).toHaveCount(0);

    // Historical Outputs view suppresses unrelated mkt Gate and revision forms
    await selectDesktopView(page, 'outputs');
    await expect(page.getByTestId('outputs-pending-draft-card')).toHaveCount(0);
    await expect(page.getByTestId('outputs-approve-btn')).toHaveCount(0);
    await expect(page.getByTestId('output-request-revisions-btn')).toHaveCount(0);

    // Jump to Live Gate via BackgroundGateChip restores actionable Gate & composer
    await page.getByTestId('background-gate-chip').click();
    await expect(page.getByTestId('background-gate-chip')).toHaveCount(0);
    await expect(page.getByTestId('outputs-pending-draft-card')).toBeVisible();
    await expect(page.getByTestId('outputs-approve-btn')).toBeVisible();
    await expect(page.getByTestId('command-prompt-input')).toBeEnabled();

    // Approving Gate settles bound Thread, which STILL keeps Space Edit locked
    await page.getByTestId('outputs-approve-btn').click();
    await expect(page.getByTestId('outputs-pending-draft-card')).toHaveCount(0);
    await expect(page.getByTestId('desktop-space-edit-toggle')).toBeDisabled();

    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #41 Revision 1');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #41 Revision 1');
    expect(errors).toEqual([]);
  });

  test('Issue #41 Revision 2 Desktop empty-Squad isolation: active/completed mkt and factory-14 leak zero cards into ops/dev and restore cleanly on return', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=hitl&panel=thread');

    await expect(page.locator('[data-testid^="thread-entry-"]').first()).toBeVisible();

    // 1. Active live Gate -> view-only switch to empty 'ops' shows empty Thread & empty Outputs
    await page.getByTestId('desktop-squad-toggle').click();
    await page.getByTestId('squad-card-ops').click();
    await page.getByTestId('squad-switch-confirm-btn').click();

    await expect(page.getByTestId('workflow-thread-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="thread-entry-"]')).toHaveCount(0);
    await selectDesktopView(page, 'outputs');
    await expect(page.getByTestId('workflow-outputs-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="output-entry-"]')).toHaveCount(0);
    await expect(page.getByTestId('output-entry-8')).toHaveCount(0);

    // 2. Jump back via BackgroundGateChip -> approve to completion -> idle switch to empty 'dev' isolates Outputs & Thread
    await page.getByTestId('background-gate-chip').click();
    await expect(page.getByTestId('outputs-approve-btn')).toBeVisible();
    await expect(page.getByTestId('output-entry-8')).toBeVisible();
    await page.getByTestId('outputs-approve-btn').click();
    await expect(page.getByTestId('output-entry-9')).toBeVisible();

    await page.getByTestId('squad-card-dev').click();
    await expect(page.getByTestId('workflow-outputs-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="output-entry-"]')).toHaveCount(0);
    await selectDesktopView(page, 'thread');
    await expect(page.getByTestId('workflow-thread-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="thread-entry-"]')).toHaveCount(0);

    // Switch back to 'mkt' restores completed mkt Thread & Outputs (#9 and #8)
    await page.getByTestId('squad-card-mkt').click();
    await expect(page.locator('[data-testid^="thread-entry-"]').first()).toBeVisible();
    await selectDesktopView(page, 'outputs');
    await expect(page.getByTestId('output-entry-9')).toBeVisible();
    await expect(page.getByTestId('output-entry-8')).toBeVisible();

    // 3. Recorded factory-14 -> empty 'ops' shows empty Thread & empty Outputs (zero factory-14 or Output #8 leak)
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&panel=thread');
    await expect(page.locator('[data-testid^="thread-entry-"]').first()).toBeVisible();
    await page.getByTestId('desktop-squad-toggle').click();
    await page.getByTestId('squad-card-ops').click();
    await expect(page.getByTestId('workflow-thread-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="thread-entry-"]')).toHaveCount(0);
    await selectDesktopView(page, 'outputs');
    await expect(page.getByTestId('workflow-outputs-empty')).toBeVisible();
    await expect(page.locator('[data-testid^="output-entry-"]')).toHaveCount(0);

    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #41 Revision 2');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #41 Revision 2');
    expect(errors).toEqual([]);
  });

  test('Issue #42 Persona Choreography, Ephemeral Holo-Rigs, Context Carriers & Physical-First Selection across Desktop (1440x900, 1024x664+59px) and Mobile (390x844, 669x547)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Non-frozen choreo-* URL parameter is rejected safely
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?clock=09:42&theme=daylight&scenario=choreo-easel&replay=1');
    await expect(page.getByTestId('ephemeral-holo-rig')).toHaveCount(0);

    // 2. Physical-first precedence on factory-14 thread (no ephemeral rig when Pitch Whiteboard/Roundtable exist)
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=3');
    await expect(page.locator('#depthSortedLayer')).toBeVisible();
    await expect(page.getByTestId('ephemeral-holo-rig')).toHaveCount(0);
    await expect(
      page.locator('#depthSortedLayer [data-testid="glyph-context-carrier"][data-carrier-kind="spec_dossier"]'),
    ).toBeVisible();

    // 3. All 4 frozen choreo-* scenarios + choreo-audit 1/2/3 at 1440x900
    await page.goto('./?freeze=1&clock=09:42&theme=watercolor&scenario=choreo-easel&replay=1');
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="holo_easel"][data-rig-phase="active"]'),
    ).toBeVisible();
    await expect(
      page.locator('#depthSortedLayer [data-testid="glyph-context-carrier"][data-carrier-kind="design_kit"]'),
    ).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 choreo-easel');

    await page.goto('./?freeze=1&clock=09:42&theme=cyber&scenario=choreo-diff&replay=1');
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="fold_diff_rig"][data-rig-phase="active"]'),
    ).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 choreo-diff');

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-audit&replay=1');
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="audit_spec_grid"][data-rig-verdict="REVISE"]'),
    ).toBeVisible();
    await expect(page.getByTestId('glyph-audit-probe')).toHaveCount(0);
    await expect(page.locator('#auditorScanLayer > *')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 choreo-audit REVISE');

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-audit&replay=2');
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="citation_pinboard"][data-rig-phase="active"]'),
    ).toBeVisible();
    await expect(
      page.locator('#depthSortedLayer [data-testid="glyph-context-carrier"][data-carrier-kind="spec_dossier"]'),
    ).toBeVisible();

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-audit&replay=3');
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="audit_spec_grid"][data-rig-verdict="PASS"]'),
    ).toBeVisible();
    await expect(page.getByTestId('glyph-audit-probe')).toHaveCount(0);
    await expect(page.locator('#auditorScanLayer > *')).toHaveCount(0);

    // Physical-Station QA on factory-14 (turn 13: qa.completed PASS) mounts unified AeroProbeOrbSvg
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=13');
    await expect(page.getByTestId('ephemeral-holo-rig')).toHaveCount(0);
    await expect(page.getByTestId('glyph-audit-probe')).toHaveCount(0);
    await expect(page.getByTestId('aero-probe-orb')).toHaveCount(1);
    await expect(page.getByTestId('aero-probe-orb')).toBeVisible();

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-outbox&replay=1');
    await expect(page.getByTestId('ephemeral-holo-rig')).toHaveCount(0);
    await expect(
      page.locator('#depthSortedLayer [data-testid="glyph-context-carrier"][data-carrier-kind="code_pr"][data-carrier-phase="carry"]'),
    ).toBeVisible();

    // 4. Compact Desktop 1024x664 + 59px insets zero overlap with active rig & Replay Pill
    await page.setViewportSize({ width: 1024, height: 664 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&scenario=choreo-easel&replay=1');
    await page.addStyleTag({
      content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
    });
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-viewport-mode', 'desktop');
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="holo_easel"]'),
    ).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 + 59px insets choreo-easel');

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-audit&replay=1');
    await page.addStyleTag({
      content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
    });
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="audit_spec_grid"][data-rig-verdict="REVISE"]'),
    ).toBeVisible();
    await expect(page.getByTestId('glyph-audit-probe')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 + 59px insets choreo-audit REVISE');

    // 5. Mobile 390x844 and simulated 669x547 WKWebView visualViewport containment & unobstructed rig visibility
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-audit&replay=1');
    await expect(page.locator('#stageViewport')).toHaveAttribute('data-viewport-mode', 'mobile');
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="audit_spec_grid"]'),
    ).toBeVisible();
    await expect(page.getByTestId('glyph-audit-probe')).toHaveCount(0);
    await expect(page.locator('#auditorScanLayer > *')).toHaveCount(0);

    await installSimulatedVisualViewport(page, {
      width: 669,
      height: 547,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    });
    await page.setViewportSize({ width: 669, height: 547 });
    await page.goto('./?freeze=1&clock=09:42&theme=watercolor&scenario=choreo-easel&replay=1');
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="holo_easel"]'),
    ).toBeVisible();
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-audit&replay=1');
    await expect(
      page.locator('#depthSortedLayer [data-testid="ephemeral-holo-rig"][data-rig-kind="audit_spec_grid"]'),
    ).toBeVisible();
    await expect(page.getByTestId('glyph-audit-probe')).toHaveCount(0);
    await expect(page.locator('#auditorScanLayer > *')).toHaveCount(0);
    const overflow669 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow669).toBe(false);

    await assertZeroEmojiInRenderedDom(page, 'Issue #42 Choreography');
    await assertZeroCjkInRenderedDom(page, 'Issue #42 Choreography');
    expect(errors).toEqual([]);
  });

  test('Issue #46 Desktop Dual-Dock Workbench: T open/close, Shift+D persistence & ?dock override, 1..4/Escape, splitters & corridor bounds across 1440x900 & 1024x664 (+59px insets)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Default ?thread=factory-14&freeze=1 without ?dock starts closed (48px bottom dock), T toggles open/close & Shift+D persists
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');

    const bottomDeck = page.getByTestId('bottom-studio-deck');
    const inspDock = page.getByTestId('desktop-inspector-dock');
    await expect(bottomDeck).toBeVisible();
    await expect(page.getByTestId('stage-replay-pill')).toHaveCount(0);

    // Measure BottomStudioDeck 1416px width and >= 12px gap to yielding FloatingInspectorDock
    const deckBox1440 = await bottomDeck.boundingBox();
    const inspBox1440 = await inspDock.boundingBox();
    expect(deckBox1440).not.toBeNull();
    expect(inspBox1440).not.toBeNull();
    expect(Math.round(deckBox1440!.width)).toBe(1416);
    expect(deckBox1440!.y - (inspBox1440!.y + inspBox1440!.height)).toBeGreaterThanOrEqual(12);
    await assertZeroDesktopSurfaceOverlap(page, 'Issue #46 1440x900 Bottom deck');

    // Drag top height splitter upward (+56px taller) and confirm FloatingInspectorDock maintains >= 12px clearance
    const heightSplitter = page.getByTestId('bottom-deck-height-splitter');
    const hBox = await heightSplitter.boundingBox();
    expect(hBox).not.toBeNull();
    await page.mouse.move(hBox!.x + hBox!.width / 2, hBox!.y + hBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(hBox!.x + hBox!.width / 2, hBox!.y - 56);
    await page.mouse.up();

    const deckAfterDrag = await bottomDeck.boundingBox();
    const inspAfterDrag = await inspDock.boundingBox();
    expect(deckAfterDrag!.height).toBeGreaterThan(deckBox1440!.height);
    expect(deckAfterDrag!.y - (inspAfterDrag!.y + inspAfterDrag!.height)).toBeGreaterThanOrEqual(12);

    // Drag L/R splitter then keyboard Arrow & double-click Logs fold/reopen
    const lrSplitter = page.getByTestId('bottom-deck-splitter');
    await lrSplitter.focus();
    const beforeVal = Number(await lrSplitter.getAttribute('aria-valuenow'));
    await page.keyboard.press('ArrowLeft');
    expect(Number(await lrSplitter.getAttribute('aria-valuenow'))).toBeLessThan(beforeVal);
    await page.keyboard.press('Home');
    expect(Number(await lrSplitter.getAttribute('aria-valuenow'))).toBe(45);
    await lrSplitter.dblclick();
    await expect(page.getByTestId('timeline-detail-pane')).toHaveCount(0);
    await page.getByTestId('timeline-unfold-logs-btn').click();
    await expect(page.getByTestId('timeline-detail-pane')).toBeVisible();

    // T closes workbench -> pauses replay preserving cursor & restores 48px BottomCommandDock with + Prompt reclaim
    await page.keyboard.press('t');
    await expect(bottomDeck).toHaveCount(0);
    const closedDock = page.getByTestId('desktop-bottom-dock');
    await expect(closedDock).toBeVisible();
    expect(Math.round((await closedDock.boundingBox())!.height)).toBe(48);
    await expect(page.getByTestId('desktop-reclaim-prompt-btn')).toBeVisible();

    // T reopens BottomStudioDeck preserving active block & Shift+D swaps to StudioRightWorkbench + persists in localStorage
    await page.keyboard.press('t');
    await expect(bottomDeck).toBeVisible();
    await page.getByTestId('stage-replay-speed-4').click();
    await page.getByTestId('stage-replay-mode-single').click();

    await page.keyboard.press('Shift+D');
    const rightWb = page.getByTestId('studio-right-workbench');
    await expect(rightWb).toBeVisible();
    await expect(bottomDeck).toHaveCount(0);
    await expect(page.getByTestId('stage-replay-mode-single')).toHaveAttribute('aria-pressed', 'true');
    const storedDock = await page.evaluate(() => window.localStorage.getItem('nas.ui.timelineDockSide'));
    expect(storedDock).toBe('right');

    // Reload WITHOUT ?dock= retains persisted 'right' without auto-opening on idle, then ?dock=bottom overrides without mutating storage
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(rightWb).toBeVisible();
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=bottom');
    await expect(bottomDeck).toBeVisible();
    expect(await page.evaluate(() => window.localStorage.getItem('nas.ui.timelineDockSide'))).toBe('right');

    // 2. 1024x664 Right Workbench + Open 288px Squad Drawer + Open ViewSwitcherPopover + Gate Pill + 59px inset stress
    await page.setViewportSize({ width: 1024, height: 664 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=hitl&dock=right');
    await expect(page.getByTestId('desktop-bottom-dock')).toBeVisible();
    await page.keyboard.press('t');
    await expect(rightWb).toBeVisible();

    // 36px compact header row verification + ViewSwitcherPopover + Gate pill + Escape focus return
    const headerBox = await page.getByTestId('studio-right-workbench-header').boundingBox();
    expect(Math.round(headerBox!.height)).toBe(36);
    await expect(page.getByTestId('view-switcher-gate-pill')).toBeVisible();

    const triggerBtn = page.getByTestId('view-switcher-trigger');
    await triggerBtn.click();
    const popover = page.getByTestId('view-switcher-popover');
    await expect(popover).toBeVisible();
    await expect(page.getByTestId('view-switcher-option-timeline')).toBeVisible();
    await expect(page.getByTestId('view-switcher-option-inspector')).toBeVisible();
    await expect(page.getByTestId('view-switcher-option-outputs')).toBeVisible();
    await expect(page.getByTestId('view-switcher-option-roster')).toBeVisible();

    // Open Squad drawer (288px) -> assert >= 332px center corridor & zero overlap with BottomCommandDock
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    expect(await triggerBtn.evaluate((el) => document.activeElement === el)).toBe(true);

    await page.keyboard.press('[');
    const drawerBox = await page.getByTestId('desktop-squad-drawer').boundingBox();
    const wbCardBox = await page.locator('.studio-right-workbench__card').boundingBox();
    expect(drawerBox).not.toBeNull();
    expect(wbCardBox).not.toBeNull();
    expect(Math.round(wbCardBox!.x - (drawerBox!.x + drawerBox!.width))).toBeGreaterThanOrEqual(332);
    await assertZeroDesktopSurfaceOverlap(page, 'Issue #46 1024x664 Right Workbench + 288px Squad Drawer');

    // Add 59px side safe-area insets -> BottomCommandDock compacts cleanly and stays disjoint from both Right Workbench and open Squad drawer
    await page.addStyleTag({
      content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
    });
    const dockWithInsets = await page.getByTestId('desktop-bottom-dock').boundingBox();
    const drawerWithInsets = await page.getByTestId('desktop-squad-drawer').boundingBox();
    const wbCardWithInsets = await page.locator('.studio-right-workbench__card').boundingBox();
    expect(dockWithInsets!.x + dockWithInsets!.width).toBeLessThanOrEqual(wbCardWithInsets!.x);
    if (drawerWithInsets!.y + drawerWithInsets!.height > dockWithInsets!.y) {
      expect(dockWithInsets!.x).toBeGreaterThanOrEqual(drawerWithInsets!.x + drawerWithInsets!.width);
    }
    await assertZeroDesktopSurfaceOverlap(page, 'Issue #46 1024x664 + 59px insets Right Workbench + Squad');

    // Alt+1..4 / 1..4 keyboard view selection & ] fold
    await page.keyboard.press('2');
    await expect(rightWb).toHaveAttribute('data-timeline-view', 'inspector');
    await page.keyboard.press('Alt+3');
    await expect(rightWb).toHaveAttribute('data-timeline-view', 'outputs');
    await page.keyboard.press('Alt+1');
    await expect(rightWb).toHaveAttribute('data-timeline-view', 'timeline');

    // 3. Reclaimed + Prompt preserves draft text and returns cleanly to live editable composer
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight');
    await page.getByTestId('command-prompt-input').fill('Preserve my unsent draft');
    await page.getByTestId('desktop-squad-toggle').click();
    await page.getByTestId('squad-card-factory').click();
    await expect(page.getByTestId('desktop-reclaim-prompt-btn')).toBeVisible();
    await page.getByTestId('desktop-reclaim-prompt-btn').click();
    await expect(page.getByTestId('command-prompt-input')).toBeEnabled();
    await expect(page.getByTestId('command-prompt-input')).toHaveValue('Preserve my unsent draft');

    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'Desktop Issue #46 full pass');
    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #46 full pass');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #46 full pass');
    expect(errors).toEqual([]);
  });

  test('Issue #46 Rev 1 Desktop Same-Lane Hit-Targets (1440x900) & Compact 1024x664 Right Workbench Gate + Active Replay Header Non-Overlap', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. 1440x900 Multi-clip same-lane elementFromPoint & click reachability
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1');
    await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();

    const assertDesktopClipsHitOwnButton = async (blockIds: readonly string[], label: string) => {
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
          `${item.id} center hits own clip button (got "${item.hitClass}", ${label})`,
        ).toBe(true);
      }
    };

    // Collapsed tracks hide laneIndex > 0 secondary frames and surface overlap pulse strips on laneIndex === 0
    for (const hiddenSecondaryId of ['factory-14-02', 'factory-14-05', 'factory-14-08'] as const) {
      await expect(page.getByTestId(`timeline-clip-${hiddenSecondaryId}`)).toHaveCount(0);
    }
    for (const pulsedId of ['factory-14-01', 'factory-14-04', 'factory-14-09', 'factory-14-12'] as const) {
      await expect(page.getByTestId(`timeline-clip-${pulsedId}`)).toHaveAttribute(
        'data-concurrent-collapsed',
        'true',
      );
      await expect(page.getByTestId(`timeline-clip-pulse-${pulsedId}`)).toHaveCount(1);
    }
    for (const widePulsedId of ['factory-14-04', 'factory-14-09'] as const) {
      await expect(page.getByTestId(`timeline-clip-pulse-${widePulsedId}`)).toBeVisible();
    }

    const collapsedAraFirstLane = [
      'factory-14-01',
      'factory-14-04',
      'factory-14-09',
      'factory-14-12',
    ] as const;
    await assertDesktopClipsHitOwnButton(
      [...collapsedAraFirstLane, 'factory-14-03', 'factory-14-06', 'factory-14-07'],
      '1440x900 collapsed tracks',
    );

    await page.getByTestId('timeline-rail-expand-ara').click();
    const expandedAraClips = [
      'factory-14-01',
      'factory-14-02',
      'factory-14-04',
      'factory-14-05',
      'factory-14-08',
      'factory-14-09',
    ] as const;
    for (const clipId of expandedAraClips) {
      const box = await page.getByTestId(`timeline-clip-${clipId}`).boundingBox();
      expect(box, `Expanded clip ${clipId} boundingBox`).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(26);
      expect(box!.height).toBeLessThanOrEqual(28);
    }
    const subLane0Box = await page.getByTestId('timeline-clip-factory-14-01').boundingBox();
    const subLane1Box = await page.getByTestId('timeline-clip-factory-14-02').boundingBox();
    expect(subLane1Box!.y).toBeGreaterThan(subLane0Box!.y + 20);
    await assertDesktopClipsHitOwnButton(expandedAraClips, '1440x900 expanded ara sub-lanes');
    await page.getByTestId('timeline-rail-expand-ara').click();
    await expect(page.getByTestId('timeline-clip-factory-14-02')).toHaveCount(0);

    // Early, middle, and late clips select cleanly on single desktop click
    await page.getByTestId('timeline-clip-factory-14-09').click();
    await expect(page.getByTestId('timeline-clip-factory-14-09')).toHaveAttribute('data-selected', 'true');
    await page.getByTestId('timeline-clip-factory-14-04').click();
    await expect(page.getByTestId('timeline-clip-factory-14-04')).toHaveAttribute('data-selected', 'true');
    await page.getByTestId('timeline-clip-factory-14-01').click();
    await expect(page.getByTestId('timeline-clip-factory-14-01')).toHaveAttribute('data-selected', 'true');

    // 2. 1024x664 Compact Right Workbench + 288px Squad Drawer: single-row 36px header containment across Gate, Replay Play/Pause, End-Hold Again, and Return to Live Gate
    const assertCompactRightHeaderContainment = async (label: string) => {
      const report = await page.evaluate(() => {
        const hdr = document.querySelector('[data-testid="studio-right-workbench-header"]');
        if (!hdr) return { missing: true, height: 0, scrollW: 0, clientW: 0, trigLabelW: 0, clipped: [], overlaps: [] };
        const hr = hdr.getBoundingClientRect();
        const btns = Array.from(hdr.querySelectorAll('button'))
          .filter((b) => b.offsetParent !== null)
          .map((b) => {
            const r = b.getBoundingClientRect();
            return {
              id: b.getAttribute('data-testid') || b.textContent?.trim() || 'btn',
              x: r.left,
              r: r.right,
              y: r.top,
              b: r.bottom,
            };
          });
        const clipped = btns
          .filter((b) => b.x < hr.left - 1 || b.r > hr.right + 1 || b.y < hr.top - 1 || b.b > hr.bottom + 1)
          .map((b) => b.id);
        const overlaps: string[] = [];
        for (let i = 0; i < btns.length; i++) {
          for (let j = i + 1; j < btns.length; j++) {
            const a = btns[i];
            const b = btns[j];
            if (a.x < b.r - 0.5 && a.r > b.x + 0.5 && a.y < b.b - 0.5 && a.b > b.y + 0.5) {
              overlaps.push(`${a.id}::${b.id}`);
            }
          }
        }
        const trigLbl = hdr.querySelector('.view-switcher__trigger-label')?.getBoundingClientRect();
        return {
          missing: false,
          height: hr.height,
          scrollW: hdr.scrollWidth,
          clientW: hdr.clientWidth,
          trigLabelW: trigLbl ? trigLbl.width : 0,
          clipped,
          overlaps,
        };
      });
      expect(report.missing, label).toBe(false);
      expect(Math.round(report.height), `header height ~36px (${label})`).toBeLessThanOrEqual(38);
      expect(Math.round(report.height), `header height >= 35px (${label})`).toBeGreaterThanOrEqual(35);
      expect(report.scrollW, `header horizontal containment (${label})`).toBeLessThanOrEqual(
        report.clientW + 1,
      );
      expect(report.trigLabelW, `trigger label readable (${label})`).toBeGreaterThanOrEqual(14);
      expect(report.clipped, `zero clipped header buttons (${label})`).toEqual([]);
      expect(report.overlaps, `zero pairwise header overlaps (${label})`).toEqual([]);
    };

    await page.setViewportSize({ width: 1024, height: 664 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=hitl&dock=right');
    await expect(page.getByTestId('desktop-timeline-toggle')).toBeVisible();
    await page.keyboard.press('t');
    await expect(page.getByTestId('studio-right-workbench-header')).toBeVisible();
    await page.keyboard.press('[');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await expect(
      page.getByTestId('studio-right-workbench-header').getByTestId('view-switcher-gate-pill'),
    ).toBeVisible();
    await assertCompactRightHeaderContainment('1024x664 Live Gate + 288px Squad Drawer');
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 Live Gate + Right Workbench');

    // HITL + active replay transport (Play, wider Pause label, end-hold Again) + live stage-replay-jump-gate chip
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=hitl&replay=1&dock=right');
    await expect(page.getByTestId('studio-right-workbench-header')).toBeVisible();
    await page.keyboard.press('[');
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await expect(page.getByTestId('stage-replay-toggle')).toBeVisible();
    await expect(page.getByTestId('stage-replay-jump-gate')).toBeVisible();
    await assertCompactRightHeaderContainment('1024x664 HITL Replay Play + Right Workbench');
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 HITL Replay Play');

    await page.getByTestId('stage-replay-toggle').click();
    await expect(page.getByTestId('stage-replay-toggle')).toHaveText('Pause');
    await assertCompactRightHeaderContainment('1024x664 HITL Replay Pause + Right Workbench');
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 HITL Replay Pause');

    const ruler = page.getByTestId('timeline-ruler');
    const rulerBox = await ruler.boundingBox();
    expect(rulerBox).not.toBeNull();
    await page.mouse.click(rulerBox!.x + rulerBox!.width - 1, rulerBox!.y + rulerBox!.height / 2);
    await expect(page.getByTestId('stage-replay-restart')).toBeVisible();
    await assertCompactRightHeaderContainment('1024x664 HITL Replay End-Hold Again + Right Workbench');
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 HITL Replay End-Hold Again');

    // Return via Jump to Live Gate opens Outputs for review, and pressing 1 restores Gate pill in the 36px Timeline header cleanly
    await page.getByTestId('stage-replay-jump-gate').click();
    await expect(page.getByTestId('studio-right-workbench')).toHaveAttribute('data-timeline-view', 'outputs');
    await expect(page.getByTestId('outputs-approve-btn')).toBeVisible();
    await page.keyboard.press('1');
    await expect(page.getByTestId('studio-right-workbench')).toHaveAttribute('data-timeline-view', 'timeline');
    await expect(
      page.getByTestId('studio-right-workbench-header').getByTestId('view-switcher-gate-pill'),
    ).toBeVisible();
    await assertCompactRightHeaderContainment('1024x664 Returned to Live Gate');
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 Returned to Live Gate');

    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'Desktop Issue #46 Rev 1 hit-targets & compact header');
    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #46 Rev 1 hit-targets & compact header');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #46 Rev 1 hit-targets & compact header');
    expect(errors).toEqual([]);
  });

  test('Stage 2 Phase B Rev 2: Option A tokens, zero rail truncation, Links Off/Focus/All, Stealth Idle Fold, 1:1 splitter & decoupled Role logs', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Option A styling & NLE chrome parity across daylight, watercolor, cyber + zero rail truncation in bottom & right docks
    for (const theme of ['daylight', 'watercolor', 'cyber'] as const) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`./?freeze=1&clock=09:42&theme=${theme}&thread=factory-14&replay=1&dock=bottom`);
      await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();

      const styleAudit = await page.evaluate(() => {
        const clip = document.querySelector<HTMLElement>('[data-testid="timeline-clip-factory-14-01"]');
        const ear = clip?.querySelector<HTMLElement>('.timeline-clip__trim-ear');
        const ruler = document.querySelector<HTMLElement>('.timeline-deck__ruler');
        const dots = document.querySelector<HTMLElement>('.timeline-deck__ruler-dots');
        const playhead = document.querySelector<HTMLElement>('[data-testid="timeline-playhead"]');
        const cap = document.querySelector<HTMLElement>('[data-testid="timeline-playhead-cap"]');
        const clipCs = clip ? getComputedStyle(clip) : null;
        const earRect = ear?.getBoundingClientRect() ?? null;
        const rulerRect = ruler?.getBoundingClientRect() ?? null;
        const playheadCs = playhead ? getComputedStyle(playhead) : null;
        const capRect = cap?.getBoundingClientRect() ?? null;
        return {
          bgImage: clipCs?.backgroundImage ?? '',
          borderRadius: clipCs?.borderRadius ?? '',
          clipH: clip?.getBoundingClientRect().height ?? 0,
          earW: earRect?.width ?? 0,
          earH: earRect?.height ?? 0,
          rulerH: rulerRect?.height ?? 0,
          hasDots: Boolean(dots),
          playheadBg: playheadCs?.backgroundColor ?? '',
          playheadW: playhead?.getBoundingClientRect().width ?? 0,
          capW: capRect?.width ?? 0,
          capH: capRect?.height ?? 0,
        };
      });

      expect(styleAudit.bgImage, `${theme} gradient clip fill`).toContain('linear-gradient');
      expect(styleAudit.borderRadius, `${theme} 9px clip radius`).toBe('9px');
      expect(styleAudit.clipH).toBeGreaterThanOrEqual(27.5);
      expect(styleAudit.clipH).toBeLessThanOrEqual(28.5);
      expect(styleAudit.earW).toBeGreaterThanOrEqual(2.5);
      expect(styleAudit.earW).toBeLessThanOrEqual(3.5);
      expect(styleAudit.earH).toBeGreaterThanOrEqual(13.5);
      expect(styleAudit.earH).toBeLessThanOrEqual(14.5);
      expect(styleAudit.rulerH).toBeGreaterThanOrEqual(25);
      expect(styleAudit.rulerH).toBeLessThanOrEqual(27);
      expect(styleAudit.hasDots).toBe(true);
      expect(styleAudit.playheadBg).toBe('rgb(249, 115, 22)');
      expect(styleAudit.playheadW).toBeGreaterThanOrEqual(1.5);
      expect(styleAudit.playheadW).toBeLessThanOrEqual(2.5);
      expect(styleAudit.capW).toBeGreaterThanOrEqual(8.5);
      expect(styleAudit.capW).toBeLessThanOrEqual(9.5);
      expect(styleAudit.capH).toBeGreaterThanOrEqual(15.5);
      expect(styleAudit.capH).toBeLessThanOrEqual(16.5);
    }

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=bottom');
    await page.getByTestId('timeline-rail-expand-ara').click();
    const expandedRowBox = await page.getByTestId('timeline-lane-ara').boundingBox();
    const expandedClipBox = await page.getByTestId('timeline-clip-factory-14-02').boundingBox();
    expect(expandedRowBox!.height).toBeGreaterThanOrEqual(71.5);
    expect(expandedRowBox!.height).toBeLessThanOrEqual(72.5);
    expect(expandedClipBox!.height).toBeGreaterThanOrEqual(26.5);
    expect(expandedClipBox!.height).toBeLessThanOrEqual(27.5);
    await page.getByTestId('timeline-rail-expand-ara').click();

    for (const dock of ['bottom', 'right'] as const) {
      await page.goto(`./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=${dock}`);
      await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
      const railAudit = await page.evaluate(() => {
        const rows = ['ara', 'miro', 'zoe', 'kai', 'leo'].map((id) => {
          const row = document.querySelector<HTMLElement>(`[data-testid="timeline-rail-row-${id}"]`);
          const nameEl = row?.querySelector<HTMLElement>('.timeline-rail__name');
          const roleEl = row?.querySelector<HTMLElement>('.timeline-rail__role');
          return {
            id,
            found: Boolean(row && nameEl && roleEl),
            nameOverflow: nameEl ? nameEl.scrollWidth - nameEl.clientWidth : 99,
            roleOverflow: roleEl ? roleEl.scrollWidth - roleEl.clientWidth : 99,
          };
        });
        return rows;
      });
      for (const r of railAudit) {
        expect(r.found, `${dock} rail row ${r.id}`).toBe(true);
        expect(r.nameOverflow, `${dock} name untruncated (${r.id})`).toBeLessThanOrEqual(1);
        expect(r.roleOverflow, `${dock} role untruncated (${r.id})`).toBeLessThanOrEqual(1);
      }
    }

    // 2. Links: Off | Focus | All semantics
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=bottom');
    const overlay = page.getByTestId('timeline-causal-overlay');
    const causalPaths = page.locator('[data-testid="timeline-causal-overlay"] path[data-causal-mode]');
    const dimmedClips = page.locator('[data-testid^="timeline-clip-"][data-dimmed="true"]');

    await expect(overlay).toHaveAttribute('data-link-mode', 'focus');
    await expect(overlay).toHaveAttribute('data-focused-block-id', '');
    await expect(causalPaths).toHaveCount(0);
    await expect(dimmedClips).toHaveCount(0);

    await page.getByTestId('timeline-rail-select-kai').click();
    await expect(causalPaths).toHaveCount(0);
    await expect(dimmedClips).toHaveCount(0);

    await page.getByTestId('timeline-clip-factory-14-01').hover();
    await expect(overlay).toHaveAttribute('data-focused-block-id', 'factory-14-01');
    const focusPathCount = await causalPaths.count();
    expect(focusPathCount).toBeGreaterThan(0);
    expect(await dimmedClips.count()).toBeGreaterThan(0);

    await page.getByTestId('timeline-links-off').click();
    await expect(overlay).toHaveAttribute('data-link-mode', 'off');
    await expect(causalPaths).toHaveCount(0);
    await expect(dimmedClips).toHaveCount(0);

    await page.getByTestId('timeline-links-all').click();
    await expect(overlay).toHaveAttribute('data-link-mode', 'all');
    const allPathCount = await causalPaths.count();
    expect(allPathCount).toBeGreaterThan(focusPathCount);
    await expect(dimmedClips).toHaveCount(0);
    await page.getByTestId('timeline-links-focus').click();

    // 3. Pure Stealth Idle Fold (resting opacity 0, zero MutationObserver childList rebuild, #root/deck clamp, Hard Rule 11)
    for (const vp of [
      { width: 1440, height: 900, label: '1440x900' },
      { width: 1024, height: 664, label: '1024x664' },
    ] as const) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=bottom');
      await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();

      const hud = page.getByTestId('timeline-idle-fold-hud');
      await expect(hud).toHaveAttribute('data-visible', 'false');
      await expect(hud).toBeHidden();

      const foldTarget = await page.evaluate(() => {
        const deck = document.querySelector<HTMLElement>('[data-testid="stage-timeline-deck"]');
        const scroller = document.querySelector<HTMLElement>('[data-testid="timeline-track-scroller"]');
        if (!deck || !scroller) return null;
        const scRect = scroller.getBoundingClientRect();
        const seams = Array.from(
          deck.querySelectorAll<HTMLElement>('[data-fold-variant="seam"]'),
        );
        const visibleSeam = seams.find((el) => {
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2;
          return r.width > 0 && cx >= scRect.left + 12 && cx <= scRect.right - 12;
        });
        if (!visibleSeam) return null;
        const veil = visibleSeam.querySelector<HTMLElement>('.timeline-idle-fold__veil');
        const fid = visibleSeam.getAttribute('data-fold-group-id') ?? '';
        const rulerFold = deck.querySelector<HTMLElement>(
          `[data-testid="timeline-idle-fold-ruler-${fid}"]`,
        );
        const sr = visibleSeam.getBoundingClientRect();
        const rr = rulerFold?.getBoundingClientRect() ?? null;
        return {
          fid,
          veilOpacityAtRest: veil ? getComputedStyle(veil).opacity : 'missing',
          seamX: sr.left + sr.width / 2,
          seamY: sr.top + sr.height / 2,
          rulerX: rr ? rr.left + rr.width / 2 : null,
          rulerY: rr ? rr.top + rr.height / 2 : null,
        };
      });

      expect(foldTarget, `Visible seam fold target at ${vp.label}`).not.toBeNull();
      expect(foldTarget!.veilOpacityAtRest).toBe('0');

      await page.evaluate(() => {
        const deck = document.querySelector('[data-testid="stage-timeline-deck"]');
        const w = window as unknown as {
          __nasFoldMutations?: number;
          __nasFoldObserver?: MutationObserver;
        };
        w.__nasFoldObserver?.disconnect();
        w.__nasFoldMutations = 0;
        if (deck) {
          const obs = new MutationObserver((records) => {
            for (const rec of records) {
              if (rec.type === 'childList') {
                w.__nasFoldMutations = (w.__nasFoldMutations ?? 0) + 1;
              }
            }
          });
          obs.observe(deck, { childList: true, subtree: true });
          w.__nasFoldObserver = obs;
        }
      });

      await page.mouse.move(foldTarget!.seamX, foldTarget!.seamY - 8);
      await page.mouse.move(foldTarget!.seamX, foldTarget!.seamY);
      await page.mouse.move(foldTarget!.seamX, foldTarget!.seamY + 8);

      await expect(hud).toHaveAttribute('data-visible', 'true');
      await expect(hud).toBeVisible();
      const foldMutations = await page.evaluate(() => {
        const w = window as unknown as {
          __nasFoldMutations?: number;
          __nasFoldObserver?: MutationObserver;
        };
        w.__nasFoldObserver?.disconnect();
        return w.__nasFoldMutations ?? 0;
      });
      expect(foldMutations, `Zero childList mutations across fold pointermove (${vp.label})`).toBe(0);

      const clampBoxes = await page.evaluate(() => {
        const root = document.getElementById('root')?.getBoundingClientRect();
        const deck = document
          .querySelector<HTMLElement>('[data-testid="stage-timeline-deck"]')
          ?.getBoundingClientRect();
        const h = document
          .querySelector<HTMLElement>('[data-testid="timeline-idle-fold-hud"]')
          ?.getBoundingClientRect();
        return { root, deck, h };
      });
      expect(clampBoxes.h!.left).toBeGreaterThanOrEqual(clampBoxes.deck!.left - 1);
      expect(clampBoxes.h!.right).toBeLessThanOrEqual(clampBoxes.deck!.right + 1);
      expect(clampBoxes.h!.top).toBeGreaterThanOrEqual(clampBoxes.deck!.top - 1);
      expect(clampBoxes.h!.bottom).toBeLessThanOrEqual(clampBoxes.deck!.bottom + 1);
      expect(clampBoxes.h!.left).toBeGreaterThanOrEqual(clampBoxes.root!.left - 1);
      expect(clampBoxes.h!.right).toBeLessThanOrEqual(clampBoxes.root!.right + 1);
      await assertZeroDesktopSurfaceOverlap(page, `Stealth Idle Fold HUD revealed (${vp.label})`);

      if (foldTarget!.rulerX !== null && foldTarget!.rulerY !== null) {
        const playheadBeforeRulerFold = await page
          .getByTestId('timeline-playhead')
          .getAttribute('data-playhead-sim-ms');
        await page.mouse.click(foldTarget!.rulerX, foldTarget!.rulerY);
        await expect(page.getByTestId('timeline-playhead')).toHaveAttribute(
          'data-playhead-sim-ms',
          playheadBeforeRulerFold!,
        );
      }

      // Clicking outside the fold dismisses HUD
      await page.mouse.click(12, 12);
      await expect(hud).toHaveAttribute('data-visible', 'false');
    }

    // 4. Smooth 1:1 horizontal bottom splitter + Fit lockstep scaling at 1440x900 & 1024x664
    for (const [vw, vh, deltaPx] of [
      [1440, 900, 120],
      [1024, 664, 60],
    ] as const) {
      await page.setViewportSize({ width: vw, height: vh });
      await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=bottom');
      const splitter = page.getByTestId('bottom-deck-splitter');
      const scroller = page.getByTestId('timeline-track-scroller');
      const sBox0 = (await splitter.boundingBox())!;
      const scBox0 = (await scroller.boundingBox())!;
      const startX = sBox0.x + sBox0.width / 2;
      const startY = sBox0.y + sBox0.height / 2;

      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX + 5, startY, { steps: 3 });
      const sBoxPlus5 = (await splitter.boundingBox())!;
      expect(Math.abs(sBoxPlus5.x - sBox0.x - 5)).toBeLessThanOrEqual(1.5);

      await page.mouse.move(startX + deltaPx, startY, { steps: 6 });
      const sBoxMoved = (await splitter.boundingBox())!;
      const scBoxMoved = (await scroller.boundingBox())!;
      expect(Math.abs(sBoxMoved.x - sBox0.x - deltaPx)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(scBoxMoved.width - scBox0.width - deltaPx)).toBeLessThanOrEqual(4);

      // Escape during drag restores initial width
      await page.keyboard.press('Escape');
      const sBoxEsc = (await splitter.boundingBox())!;
      expect(Math.abs(sBoxEsc.x - sBox0.x)).toBeLessThanOrEqual(1.5);
      await page.mouse.up();

      // Re-drag and release commits cleanly
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX + deltaPx, startY, { steps: 4 });
      await page.mouse.up();
      const sBoxCommitted = (await splitter.boundingBox())!;
      expect(Math.abs(sBoxCommitted.x - sBox0.x - deltaPx)).toBeLessThanOrEqual(1.5);
    }

    // 5. Decoupled Role Logs, Whole-Row Trough Highlight, Chapter Seek & Clip Drill/Back in both docks
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const dock of ['bottom', 'right'] as const) {
      await page.goto(`./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=${dock}`);
      await expect(page.getByTestId('timeline-rail-row-ara')).toHaveAttribute('data-selected', 'true');
      await expect(page.getByTestId('timeline-lane-ara')).toHaveAttribute('data-selected', 'true');
      await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'role');
      await expect(page.locator('[data-testid^="timeline-clip-"][data-selected="true"]')).toHaveCount(0);

      const initialPlayhead = await page.getByTestId('timeline-playhead').getAttribute('data-playhead-sim-ms');
      await page.getByTestId('timeline-rail-select-kai').click();
      await expect(page.getByTestId('timeline-rail-row-kai')).toHaveAttribute('data-selected', 'true');
      await expect(page.getByTestId('timeline-lane-kai')).toHaveAttribute('data-selected', 'true');
      await expect(page.getByTestId('timeline-rail-row-ara')).toHaveAttribute('data-selected', 'false');
      await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'role');
      await expect(page.getByTestId('block-log-panel')).toContainText('Kai');
      await expect(page.getByTestId('timeline-playhead')).toHaveAttribute('data-playhead-sim-ms', initialPlayhead!);

      // Empty trough click on Zoe row selects Zoe Role without touching playhead
      const emptyZoePoint = await page.evaluate(() => {
        const lane = document.querySelector<HTMLElement>('[data-testid="timeline-lane-zoe"]');
        if (!lane) return null;
        const lr = lane.getBoundingClientRect();
        const clipRects = Array.from(lane.querySelectorAll<HTMLElement>('.timeline-clip, button')).map((el) =>
          el.getBoundingClientRect(),
        );
        const y = lr.top + lr.height / 2;
        for (let x = lr.left + 8; x < lr.right - 8; x += 12) {
          if (!clipRects.some((cr) => x >= cr.left - 2 && x <= cr.right + 2)) {
            return { x, y };
          }
        }
        return null;
      });
      expect(emptyZoePoint, `Empty trough point in ${dock} Zoe lane`).not.toBeNull();
      await page.mouse.click(emptyZoePoint!.x, emptyZoePoint!.y);
      await expect(page.getByTestId('timeline-rail-row-zoe')).toHaveAttribute('data-selected', 'true');
      await expect(page.getByTestId('timeline-lane-zoe')).toHaveAttribute('data-selected', 'true');
      await expect(page.getByTestId('block-log-panel')).toContainText('Zoe');
      await expect(page.getByTestId('timeline-playhead')).toHaveAttribute('data-playhead-sim-ms', initialPlayhead!);

      // Clicking a chapter card seeks playhead while preserving role scope
      await page.locator('[data-testid^="block-log-chapter-"]').nth(1).click();
      await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'role');
      const playheadAfterChapter = await page
        .getByTestId('timeline-playhead')
        .getAttribute('data-playhead-sim-ms');
      expect(playheadAfterChapter).not.toBe(initialPlayhead);

      // Drilling clip factory-14-01 -> back to Ara Role logs -> re-drilling factory-14-01
      await page.getByTestId('timeline-clip-factory-14-01').click();
      await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'clip');
      await expect(page.getByTestId('timeline-clip-factory-14-01')).toHaveAttribute('data-selected', 'true');
      await page.getByTestId('block-log-back-to-role').click();
      await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'role');
      await expect(page.getByTestId('timeline-clip-factory-14-01')).toHaveAttribute('data-selected', 'false');
      await page.getByTestId('timeline-clip-factory-14-01').click();
      await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'clip');
    }

    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'Desktop Issue #46 Rev 2');
    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #46 Rev 2');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #46 Rev 2');
    expect(errors).toEqual([]);
  });

  test('Stage 2 Phase B Rev 3: Toolbar Multi-Row Wrapping & Playhead Track-Grid Bounds across 1440x900 and 1024x664', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const assertDesktopToolbarContainment = async (label: string) => {
      const report = await page.evaluate(() => {
        const toolbar = document.querySelector<HTMLElement>('[data-testid="timeline-toolbar"]');
        if (!toolbar) return { missing: true as const };
        const bar = toolbar.getBoundingClientRect();
        const requiredIds = [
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
        const controls = requiredIds.map((id) => {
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
      });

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

    const assertDesktopPlayheadBounds = async (label: string) => {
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

    for (const [vw, vh, labelPrefix] of [
      [1440, 900, '1440x900'],
      [1024, 664, '1024x664'],
    ] as const) {
      await page.setViewportSize({ width: vw, height: vh });
      for (const dock of ['bottom', 'right'] as const) {
        await page.goto(`./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=${dock}`);
        await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
        await assertDesktopToolbarContainment(`${labelPrefix} ?dock=${dock}`);
        await assertDesktopPlayheadBounds(`${labelPrefix} ?dock=${dock} collapsed`);

        await page.getByTestId('timeline-rail-expand-ara').click();
        await assertDesktopPlayheadBounds(`${labelPrefix} ?dock=${dock} expanded`);
        await page.getByTestId('timeline-rail-expand-ara').click();
        await assertZeroDesktopSurfaceOverlap(page, `${labelPrefix} ?dock=${dock} Rev 3`);
      }
    }

    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'Desktop Issue #46 Rev 3');
    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #46 Rev 3');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #46 Rev 3');
    expect(errors).toEqual([]);
  });

  test('Stage 2 Phase B Rev 4: 288px zero-scroll 5-track fit, synchronized sticky scroll, scroll-aware Stealth Idle Fold HUD, real UTC clocks & leaf interval-union logs', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const waitPaintedFrames = async () => {
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    };

    const assertSynchronizedScrolledView = async (label: string) => {
      const report = await page.evaluate(() => {
        const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
        const corner = document.querySelector<HTMLElement>('.timeline-deck__rail-corner');
        const ruler = document.querySelector<HTMLElement>('[data-testid="timeline-ruler"]');
        const cap = document.querySelector<HTMLElement>('[data-testid="timeline-playhead-cap"]');
        const badge = document.querySelector<HTMLElement>('[data-testid="timeline-date-badge"]');
        const firstTick = ruler?.querySelector<HTMLElement>('.timeline-deck__ruler-tick[data-tick-edge="start"]');
        const lastTick = ruler?.querySelector<HTMLElement>('.timeline-deck__ruler-tick[data-tick-edge="end"]');
        const rulerFolds = Array.from(
          ruler?.querySelectorAll<HTMLElement>('[data-fold-variant="ruler"]') ?? [],
        );
        const kaiRail = document.querySelector<HTMLElement>('[data-testid="timeline-rail-row-kai"]');
        const kaiLane = document.querySelector<HTMLElement>('[data-testid="timeline-lane-kai"]');
        const leoRail = document.querySelector<HTMLElement>('[data-testid="timeline-rail-row-leo"]');
        const leoLane = document.querySelector<HTMLElement>('[data-testid="timeline-lane-leo"]');
        const playhead = document.querySelector<HTMLElement>('[data-testid="timeline-playhead"]');
        if (!body || !corner || !ruler || !cap || !kaiRail || !kaiLane || !leoRail || !leoLane || !playhead) {
          return { missing: true as const };
        }
        const br = body.getBoundingClientRect();
        const cr = corner.getBoundingClientRect();
        const rr = ruler.getBoundingClientRect();
        const capR = cap.getBoundingClientRect();
        const krR = kaiRail.getBoundingClientRect();
        const klR = kaiLane.getBoundingClientRect();
        const lrR = leoRail.getBoundingClientRect();
        const llR = leoLane.getBoundingClientRect();
        const phR = playhead.getBoundingClientRect();
        const nleVarRaw = body.style.getPropertyValue('--nle-scroll-top');
        const nleVarPx = nleVarRaw ? Number.parseFloat(nleVarRaw) : 0;

        const intersects = (a: DOMRect, b: DOMRect) =>
          Math.min(a.right, b.right) > Math.max(a.left, b.left) + 0.5 &&
          Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 0.5;

        const badgeR = badge?.getBoundingClientRect() ?? null;
        const badgeIntersectsTickOrFold = Boolean(
          badgeR &&
            ((firstTick && intersects(badgeR, firstTick.getBoundingClientRect())) ||
              rulerFolds.some((f) => intersects(badgeR, f.getBoundingClientRect()))),
        );

        return {
          missing: false as const,
          scrollTop: body.scrollTop,
          nleVarPx,
          cornerTopDiff: Math.abs(cr.top - br.top),
          rulerTopDiff: Math.abs(rr.top - br.top),
          capInsideRulerY: capR.top >= rr.top - 1 && capR.bottom <= rr.bottom + 1,
          kaiTopDiff: Math.abs(krR.top - klR.top),
          kaiBottomDiff: Math.abs(krR.bottom - klR.bottom),
          leoTopDiff: Math.abs(lrR.top - llR.top),
          leoBottomDiff: Math.abs(lrR.bottom - llR.bottom),
          leoLaneWidth: llR.width,
          playheadBottomDiff: Math.abs(phR.bottom - llR.bottom),
          badgeText: badge?.textContent ?? '',
          badgePointerEvents: badge ? getComputedStyle(badge).pointerEvents : '',
          badgeOverflow: badge ? badge.scrollWidth - badge.clientWidth : 0,
          badgeIntersectsTickOrFold,
          firstTickInside: firstTick
            ? firstTick.getBoundingClientRect().left >= rr.left - 1 &&
              firstTick.getBoundingClientRect().right <= rr.right + 1
            : false,
          lastTickInside: lastTick
            ? lastTick.getBoundingClientRect().left >= rr.left - 1 &&
              lastTick.getBoundingClientRect().right <= rr.right + 1
            : false,
        };
      });

      expect(report.missing, `${label} required scroll elements present`).toBe(false);
      if (report.missing) return;
      expect(Math.abs(report.nleVarPx - report.scrollTop), `${label} --nle-scroll-top synced`).toBeLessThanOrEqual(1.5);
      expect(report.cornerTopDiff, `${label} sticky rail corner at top`).toBeLessThanOrEqual(1.5);
      expect(report.rulerTopDiff, `${label} translated sticky ruler at top`).toBeLessThanOrEqual(1.5);
      expect(report.capInsideRulerY, `${label} playhead cap pinned inside ruler`).toBe(true);
      expect(report.kaiTopDiff, `${label} Kai rail/lane top align`).toBeLessThanOrEqual(1);
      expect(report.kaiBottomDiff, `${label} Kai rail/lane bottom align`).toBeLessThanOrEqual(1);
      expect(report.leoTopDiff, `${label} Leo rail/lane top align`).toBeLessThanOrEqual(1);
      expect(report.leoBottomDiff, `${label} Leo rail/lane bottom align`).toBeLessThanOrEqual(1);
      expect(report.leoLaneWidth, `${label} Leo lane width unclipped`).toBeGreaterThan(100);
      expect(report.playheadBottomDiff, `${label} playhead 0px overshoot`).toBeLessThanOrEqual(1.5);
      expect(report.badgeText, `${label} Dec 01 badge`).toBe('Dec 01');
      expect(report.badgePointerEvents, `${label} badge pointer-events none`).toBe('none');
      expect(report.badgeOverflow, `${label} badge zero overflow`).toBeLessThanOrEqual(1);
      expect(report.badgeIntersectsTickOrFold, `${label} badge never intersects tick0 or fold`).toBe(false);
      expect(report.firstTickInside, `${label} first tick inside ruler`).toBe(true);
      expect(report.lastTickInside, `${label} last tick inside ruler`).toBe(true);
    };

    // 1. Default 288px zero-scroll 5-track fit & reset at 1440x900 and 1024x664 + 276px Right default
    for (const [vw, vh, label] of [
      [1440, 900, '1440x900'],
      [1024, 664, '1024x664'],
    ] as const) {
      await page.setViewportSize({ width: vw, height: vh });
      await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=bottom');
      await expect(page.getByTestId('bottom-studio-deck')).toBeVisible();

      const launchMetrics = await page.evaluate(() => {
        const deck = document.querySelector<HTMLElement>('[data-testid="bottom-studio-deck"]');
        const insp = document.querySelector<HTMLElement>('[data-testid="desktop-inspector-dock"]');
        const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
        if (!deck || !insp || !body) return null;
        const deckR = deck.getBoundingClientRect();
        const inspR = insp.getBoundingClientRect();
        const bodyR = body.getBoundingClientRect();
        const tracks = ['ara', 'miro', 'zoe', 'kai', 'leo'].map((id) => {
          const rail = document.querySelector<HTMLElement>(`[data-testid="timeline-rail-row-${id}"]`);
          const lane = document.querySelector<HTMLElement>(`[data-testid="timeline-lane-${id}"]`);
          const nameEl = rail?.querySelector<HTMLElement>('.timeline-rail__name');
          const roleEl = rail?.querySelector<HTMLElement>('.timeline-rail__role');
          const rr = rail?.getBoundingClientRect();
          const lr = lane?.getBoundingClientRect();
          return {
            id,
            railH: rr?.height ?? 0,
            laneH: lr?.height ?? 0,
            visibleInBody: Boolean(
              lr && lr.top >= bodyR.top + 24 && lr.bottom <= bodyR.bottom + 1.5,
            ),
            nameOverflow: nameEl ? nameEl.scrollWidth - nameEl.clientWidth : 99,
            roleOverflow: roleEl ? roleEl.scrollWidth - roleEl.clientWidth : 99,
          };
        });
        return {
          deckH: deckR.height,
          inspClearance: deckR.y - (inspR.y + inspR.height),
          bodyClientH: body.clientHeight,
          bodyScrollH: body.scrollHeight,
          bodyScrollTop: body.scrollTop,
          tracks,
        };
      });

      expect(launchMetrics, `${label} launch metrics`).not.toBeNull();
      expect(Math.abs(launchMetrics!.deckH - 288), `${label} default 288px`).toBeLessThanOrEqual(1);
      expect(launchMetrics!.inspClearance, `${label} >=12px inspector clearance`).toBeGreaterThanOrEqual(12);
      expect(launchMetrics!.bodyClientH, `${label} >=216px nle-body height`).toBeGreaterThanOrEqual(216);
      expect(launchMetrics!.bodyScrollH, `${label} zero vertical scroll`).toBeLessThanOrEqual(
        launchMetrics!.bodyClientH + 1,
      );
      expect(launchMetrics!.bodyScrollTop).toBe(0);
      for (const tr of launchMetrics!.tracks) {
        expect(Math.abs(tr.railH - 38), `${label} ${tr.id} 38px rail`).toBeLessThanOrEqual(1);
        expect(Math.abs(tr.laneH - 38), `${label} ${tr.id} 38px lane`).toBeLessThanOrEqual(1);
        expect(tr.visibleInBody, `${label} ${tr.id} visible without scroll`).toBe(true);
        expect(tr.nameOverflow, `${label} ${tr.id} name untruncated`).toBeLessThanOrEqual(1);
        expect(tr.roleOverflow, `${label} ${tr.id} role untruncated`).toBeLessThanOrEqual(1);
      }
      await assertZeroDesktopSurfaceOverlap(page, `${label} Rev 4 288px default launch`);

      // Shrink via top splitter then double-click to reset to 288px
      const splitter = page.getByTestId('bottom-deck-height-splitter');
      const sBox = (await splitter.boundingBox())!;
      await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + 120, { steps: 4 });
      await page.mouse.up();
      const shrunkBox = (await page.getByTestId('bottom-studio-deck').boundingBox())!;
      expect(shrunkBox.height).toBeLessThanOrEqual(190);

      await page.getByTestId('bottom-deck-height-splitter').dblclick();
      const resetBox = (await page.getByTestId('bottom-studio-deck').boundingBox())!;
      expect(Math.abs(resetBox.height - 288), `${label} dblclick reset to 288px`).toBeLessThanOrEqual(1);
    }

    // Check 276px Right Workbench default upper split height at 1440x900
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=right');
    await expect(page.getByTestId('studio-right-workbench')).toBeVisible();
    const rightUpperBox = await page.locator('.studio-right-workbench .timeline-deck__nle-pane').boundingBox();
    expect(Math.abs(rightUpperBox!.height - 276)).toBeLessThanOrEqual(1);

    // 2. Unclipped synchronized vertical scroll + clickable Leo clip + horizontal auto-follow preserved + scroll-aware Stealth HUD
    // 2A. Bottom shrunk to 180px
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&thread=factory-14&replay=1&dock=bottom');
    const hSplit = page.getByTestId('bottom-deck-height-splitter');
    const hsBox = (await hSplit.boundingBox())!;
    await page.mouse.move(hsBox.x + hsBox.width / 2, hsBox.y + hsBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(hsBox.x + hsBox.width / 2, hsBox.y + 140, { steps: 4 });
    await page.mouse.up();

    await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
      if (body) {
        body.scrollTop = body.scrollHeight;
        body.dispatchEvent(new Event('scroll'));
      }
    });
    await waitPaintedFrames();
    await assertSynchronizedScrolledView('1440x900 Bottom 180px scrolled');
    await expect(page.getByTestId('timeline-recenter-btn')).toHaveCount(0);

    // Lower-row clip (Leo factory-14-27) is reachable via elementFromPoint & clickable when scrolled to bottom
    const leoClipHit = await page.evaluate(() => {
      const btn = document.querySelector<HTMLElement>('[data-testid="timeline-clip-factory-14-27"]');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { sameBtn: hit?.closest('button') === btn };
    });
    expect(leoClipHit?.sameBtn).toBe(true);
    await page.getByTestId('timeline-clip-factory-14-27').click();
    await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'clip');
    await page.getByTestId('block-log-back-to-role').click();
    await expect(page.getByTestId('block-log-panel')).toHaveAttribute('data-log-scope', 'role');

    // Scroll-aware Stealth Idle Fold HUD at scrollTop > 0 (both seam hover and sticky ruler click)
    const hud = page.getByTestId('timeline-idle-fold-hud');
    const visibleFoldTarget = await page.evaluate(() => {
      const deck = document.querySelector<HTMLElement>('[data-testid="stage-timeline-deck"]');
      const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
      const ruler = document.querySelector<HTMLElement>('[data-testid="timeline-ruler"]');
      if (!deck || !body || !ruler) return null;
      const rr = ruler.getBoundingClientRect();
      const br = body.getBoundingClientRect();
      const seam = deck.querySelector<HTMLElement>('[data-fold-variant="seam"]');
      if (!seam) return null;
      const sr = seam.getBoundingClientRect();
      const fid = seam.getAttribute('data-fold-group-id') ?? '';
      const rulerFold = deck.querySelector<HTMLElement>(`[data-testid="timeline-idle-fold-ruler-${fid}"]`);
      const rfr = rulerFold?.getBoundingClientRect() ?? null;
      const visTop = Math.max(sr.top, rr.bottom);
      const visBottom = Math.min(sr.bottom, br.bottom);
      return {
        fid,
        seamX: sr.left + sr.width / 2,
        seamY: (visTop + visBottom) / 2,
        rulerX: rfr ? rfr.left + rfr.width / 2 : null,
        rulerY: rfr ? rfr.top + rfr.height / 2 : null,
      };
    });
    expect(visibleFoldTarget).not.toBeNull();
    await page.mouse.move(visibleFoldTarget!.seamX, visibleFoldTarget!.seamY);
    await expect(hud).toHaveAttribute('data-visible', 'true');
    const hudText = await hud.textContent();
    expect(hudText).toMatch(/\d{2}:\d{2}:\d{2}\s*-\s*\d{2}:\d{2}:\d{2}/);
    await assertZeroDesktopSurfaceOverlap(page, '180px scrolled Stealth Idle Fold HUD');

    if (visibleFoldTarget!.rulerX !== null && visibleFoldTarget!.rulerY !== null) {
      const phBefore = await page.getByTestId('timeline-playhead').getAttribute('data-playhead-sim-ms');
      await page.mouse.click(visibleFoldTarget!.rulerX, visibleFoldTarget!.rulerY);
      await expect(page.getByTestId('timeline-playhead')).toHaveAttribute('data-playhead-sim-ms', phBefore!);
    }
    await page.mouse.click(12, 12);
    await expect(hud).toHaveAttribute('data-visible', 'false');

    // Reset vertical scroll back to 0 -> --nle-scroll-top resets cleanly to 0px
    await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
      if (body) {
        body.scrollTop = 0;
        body.dispatchEvent(new Event('scroll'));
      }
    });
    await waitPaintedFrames();
    const resetVar = await page.evaluate(() =>
      document.querySelector<HTMLElement>('.timeline-deck__nle-body')?.style.getPropertyValue('--nle-scroll-top'),
    );
    expect(resetVar).toBe('0px');

    // 2B. Expanded Ara x2 sub-lanes at 288px Bottom + 2C. StudioRightWorkbench expanded Ara x2
    await page.getByTestId('bottom-deck-height-splitter').dblclick();
    await page.getByTestId('timeline-rail-expand-ara').click();
    await waitPaintedFrames();
    await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
      if (body) {
        body.scrollTop = body.scrollHeight;
        body.dispatchEvent(new Event('scroll'));
      }
    });
    await waitPaintedFrames();
    await assertSynchronizedScrolledView('1440x900 Bottom x2 expanded scrolled');

    await page.keyboard.press('Shift+D');
    await expect(page.getByTestId('studio-right-workbench')).toBeVisible();
    await page.getByTestId('timeline-rail-expand-ara').click();
    await waitPaintedFrames();
    await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
      if (body) {
        body.scrollTop = body.scrollHeight;
        body.dispatchEvent(new Event('scroll'));
      }
    });
    await waitPaintedFrames();
    await assertSynchronizedScrolledView('1440x900 Right x2 expanded scrolled');

    // 3. Real UTC ruler, transports, Active 5h 06m & per-event HH:MM:SS across daylight, watercolor & cyber + ?clock independence
    for (const theme of ['daylight', 'watercolor', 'cyber'] as const) {
      await page.goto(`./?freeze=1&clock=23:11&theme=${theme}&thread=factory-14&replay=1&dock=bottom`);
      await expect(page.getByTestId('timeline-date-badge')).toHaveText('Dec 01');
      await expect(page.getByTestId('workbench-timecode')).toHaveText(/^\d{2}:\d{2}:\d{2} \/ 13:07:06$/);

      const fitTicks = await page
        .locator('.timeline-deck__ruler-tick')
        .allTextContents();
      expect(fitTicks[0]).toBe('06:56');
      expect(fitTicks.at(-1)).toBe('13:07');

      await page.getByTestId('timeline-zoom-4x').click();
      const zoom4Ticks = await page
        .locator('.timeline-deck__ruler-tick')
        .allTextContents();
      expect(zoom4Ticks[0]).toBe('06:56:45');
      expect(zoom4Ticks.at(-1)).toBe('13:07:06');
      await page.getByTestId('timeline-zoom-fit').click();

      // Ara Active 5h 06m & filter invariance
      await expect(page.getByTestId('block-log-duration')).toHaveText('Active 5h 06m');
      await page.getByTestId('block-log-filter-verdict').click();
      await expect(page.getByTestId('block-log-duration')).toHaveText('Active 5h 06m');
      await page.getByTestId('block-log-filter-all').click();

      const offsets = await page.locator('.block-log-panel__offset').allTextContents();
      expect(offsets.length).toBeGreaterThan(3);
      expect(offsets.every((t) => /^\d{2}:\d{2}:\d{2}$/.test(t))).toBe(true);
      expect(new Set(offsets).size).toBeGreaterThan(3);

      const bodyText = await page.evaluate(() => document.body.innerText);
      expect(bodyText).not.toMatch(/\b(74:15|238:33|370:21|380m)\b/);

      await page.keyboard.press('Shift+D');
      await expect(page.getByTestId('studio-right-workbench')).toBeVisible();
      await expect(page.getByTestId('workbench-timecode')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
      await expect(page.getByTestId('timeline-date-badge')).toHaveText('Dec 01');
    }

    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'Desktop Issue #46 Rev 4');
    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #46 Rev 4');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #46 Rev 4');
    expect(errors).toEqual([]);
  });

  test('Stage 2 Phase B Rev 5: playhead cap clamping and first/trailing ruler tick 0px overlap across startup, t=0, t=end, Fit/4x, docks, and themes', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const assertRulerGeometryClean = async (
      label: string,
      opts: { expectedStart: string; expectedEnd: string; checkStartVisibleInViewport: boolean },
    ) => {
      const report = await page.evaluate((checkStartVis) => {
        const ruler = document.querySelector<HTMLElement>('[data-testid="timeline-ruler"]');
        const cap = document.querySelector<HTMLElement>('[data-testid="timeline-playhead-cap"]');
        const playhead = document.querySelector<HTMLElement>('[data-testid="timeline-playhead"]');
        const badge = document.querySelector<HTMLElement>('[data-testid="timeline-date-badge"]');
        const corner = document.querySelector<HTMLElement>('.timeline-deck__rail-corner');
        const scroller = document.querySelector<HTMLElement>('[data-testid="timeline-track-scroller"]');
        if (!ruler || !cap || !playhead || !corner || !scroller) {
          return { missing: true as const };
        }

        const ticks = Array.from(ruler.querySelectorAll<HTMLElement>('.timeline-deck__ruler-tick'));
        const rr = ruler.getBoundingClientRect();
        const cr = cap.getBoundingClientRect();
        const pr = playhead.getBoundingClientRect();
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
          capW: cr.width,
          capH: cr.height,
          capContained:
            cr.left >= rr.left - 0.5 &&
            cr.right <= rr.right + 0.5 &&
            cr.top >= rr.top - 0.5 &&
            cr.bottom <= rr.bottom + 0.5,
          playheadContainedX: pr.left >= rr.left - 0.5 && pr.right <= rr.right + 0.5,
          capBadgeOverlap: badgeR ? overlapArea(visCap, badgeR) : 0,
          capCornerOverlap: overlapArea(visCap, cornerR),
          maxTickTickOverlap,
          tickMetrics,
          checkStartVis,
        };
      }, opts.checkStartVisibleInViewport);

      expect(report.missing, `${label} ruler geometry nodes present`).toBe(false);
      if (report.missing) return;
      expect(report.rulerH, `${label} ruler height 26px`).toBeGreaterThanOrEqual(25);
      expect(report.rulerH, `${label} ruler height 26px`).toBeLessThanOrEqual(27);
      expect(report.capW, `${label} 9px cap width`).toBeGreaterThanOrEqual(8.5);
      expect(report.capW, `${label} 9px cap width`).toBeLessThanOrEqual(9.5);
      expect(report.capH, `${label} 16px cap height`).toBeGreaterThanOrEqual(15.5);
      expect(report.capH, `${label} 16px cap height`).toBeLessThanOrEqual(16.5);
      expect(report.capContained, `${label} playhead cap contained in ruler`).toBe(true);
      expect(report.playheadContainedX, `${label} playhead hairline contained horizontally`).toBe(true);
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
        expect(startTick!.insideViewportX, `${label} start tick visible in scroller viewport`).toBe(true);
      }

      for (const t of report.tickMetrics) {
        expect(t.width, `${label} tick "${t.text}" visible`).toBeGreaterThan(0);
        expect(t.height, `${label} tick "${t.text}" visible`).toBeGreaterThan(0);
        expect(t.insideRuler, `${label} tick "${t.text}" unclipped in ruler`).toBe(true);
        expect(t.overflow, `${label} tick "${t.text}" zero overflow`).toBeLessThanOrEqual(1);
        expect(t.capOverlap, `${label} 0px cap overlap on "${t.text}"`).toBe(0);
        expect(t.badgeOverlap, `${label} 0px badge overlap on "${t.text}"`).toBe(0);
        expect(t.cornerOverlap, `${label} 0px corner overlap on "${t.text}"`).toBe(0);
      }
    };

    const seekRulerEdge = async (edge: 'start' | 'end') => {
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

    const runDockCheck = async (
      viewport: { width: number; height: number },
      theme: 'daylight' | 'watercolor' | 'cyber',
      dock: 'bottom' | 'right',
    ) => {
      const label = `${viewport.width}x${viewport.height} ${theme} ${dock}`;
      await page.setViewportSize(viewport);
      await page.goto(`./?freeze=1&clock=09:42&theme=${theme}&thread=factory-14&replay=1&dock=${dock}`);
      await expect(page.getByTestId('stage-timeline-deck')).toBeVisible();
      await expect(page.getByTestId('block-log-duration')).toHaveText('Active 5h 06m');

      const nleScrollOverflow = await page.evaluate(() => {
        const body = document.querySelector<HTMLElement>('.timeline-deck__nle-body');
        return body ? body.scrollHeight - body.clientHeight : 99;
      });
      expect(nleScrollOverflow, `${label} zero vertical scroll`).toBeLessThanOrEqual(1);

      // Startup Fit + 4x
      await assertRulerGeometryClean(`${label} startup Fit`, {
        expectedStart: '06:56',
        expectedEnd: '13:07',
        checkStartVisibleInViewport: true,
      });
      await page.getByTestId('timeline-zoom-4x').click();
      await assertRulerGeometryClean(`${label} startup 4x`, {
        expectedStart: '06:56:45',
        expectedEnd: '13:07:06',
        checkStartVisibleInViewport: true,
      });

      // t = 0 (4x -> Fit)
      await seekRulerEdge('start');
      await assertRulerGeometryClean(`${label} t=0 4x`, {
        expectedStart: '06:56:45',
        expectedEnd: '13:07:06',
        checkStartVisibleInViewport: true,
      });
      await page.getByTestId('timeline-zoom-fit').click();
      await assertRulerGeometryClean(`${label} t=0 Fit`, {
        expectedStart: '06:56',
        expectedEnd: '13:07',
        checkStartVisibleInViewport: true,
      });

      // t = end (Fit -> 4x)
      await seekRulerEdge('end');
      await assertRulerGeometryClean(`${label} t=end Fit`, {
        expectedStart: '06:56',
        expectedEnd: '13:07',
        checkStartVisibleInViewport: false,
      });
      await page.getByTestId('timeline-zoom-4x').click();
      await assertRulerGeometryClean(`${label} t=end 4x`, {
        expectedStart: '06:56:45',
        expectedEnd: '13:07:06',
        checkStartVisibleInViewport: false,
      });
    };

    for (const theme of ['daylight', 'watercolor', 'cyber'] as const) {
      await runDockCheck({ width: 1440, height: 900 }, theme, 'bottom');
      await runDockCheck({ width: 1440, height: 900 }, theme, 'right');
    }
    await runDockCheck({ width: 1024, height: 664 }, 'daylight', 'bottom');
    await runDockCheck({ width: 1024, height: 664 }, 'daylight', 'right');

    await assertZeroDuplicateIdsAndPrototypeCopy(page, 'Desktop Issue #46 Rev 5');
    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #46 Rev 5');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #46 Rev 5');
    expect(errors).toEqual([]);
  });

  test('Issue #47 Version D Spatial Choreography: Holo-Comms, RPG Callouts vs 3x Caption, Aero-Probe QA, Portal/Drone, Single Monument & Celebrations across viewports', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Cross-room Holo-Bust + Default 1x (0.5x/1x/2x RPG Callout) -> 3x/4x HUD Caption consolidation -> back to 1x
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&scenario=choreo-comms&replay=1');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('stage-replay-speed-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('voice-projection-bust').first()).toBeVisible();
    await expect(page.getByTestId('voice-direction-arc').first()).toBeVisible();
    await expect(page.locator('#isoSvg [data-agent-bubble]')).toHaveCount(0);
    await expect(page.locator('#stageHtmlOverlayLayer [data-testid^="stage-conversation-callout-"]').first()).toBeVisible();
    await expect(page.getByTestId('stage-conversation-caption')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 choreo-comms 1x default callouts');

    for (const calloutSpeed of ['0.5', '2'] as const) {
      await page.getByTestId(`stage-replay-speed-${calloutSpeed}`).click();
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
      await expect(page.locator('#stageHtmlOverlayLayer [data-testid^="stage-conversation-callout-"]').first()).toBeVisible();
      await expect(page.getByTestId('stage-conversation-caption')).toHaveCount(0);
    }
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 choreo-comms 2x callouts');

    // Switch replay speed to 3x -> consolidates callouts into ONE compact HUD Caption
    await page.getByTestId('stage-replay-speed-3').click();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('stage-conversation-caption')).toBeVisible();
    await expect(page.locator('#stageHtmlOverlayLayer [data-testid^="stage-conversation-callout-"]')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 choreo-comms 3x caption');

    // Switch replay speed to 4x -> retains compact HUD Caption
    await page.getByTestId('stage-replay-speed-4').click();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.getByTestId('stage-conversation-caption')).toBeVisible();
    await expect(page.locator('#stageHtmlOverlayLayer [data-testid^="stage-conversation-callout-"]')).toHaveCount(0);

    // Return to 1x -> restores floating RPG callouts and removes HUD caption
    await page.getByTestId('stage-replay-speed-1').click();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await expect(page.locator('#stageHtmlOverlayLayer [data-testid^="stage-conversation-callout-"]').first()).toBeVisible();
    await expect(page.getByTestId('stage-conversation-caption')).toHaveCount(0);

    // 2. Unified AeroProbeOrbSvg QA Verdicts (PASS vs REVISE vs neutral)
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-qa-verdicts&replay=1');
    await expect(page.getByTestId('aero-probe-orb').first()).toBeVisible();
    await expect(page.getByTestId('aero-probe-verdict-revise')).toBeVisible();
    await expect(page.getByTestId('glyph-audit-probe')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 choreo-qa-verdicts REVISE');

    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-qa-verdicts&replay=2');
    await expect(page.getByTestId('aero-probe-verdict-pass')).toBeVisible();

    // Absent explicit targetAgentId NEVER fabricates a fake QA target scan onto an empty chair or unrelated Agent
    await page.goto('./?freeze=1&clock=09:42&theme=daylight&scenario=choreo-qa-verdicts&replay=3');
    await expect(page.getByTestId('aero-probe-orb')).toHaveCount(0);
    await expect(page.getByTestId('aero-probe-verdict-pass')).toHaveCount(0);

    // 3. Smart Transfers (Portal vs Drone) & Single Canonical Orbital Showcase Monument across mega/quad/lshape
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&scenario=choreo-transfer&replay=1');
    await expect(page.getByTestId('smart-transfer-portal').first()).toBeVisible();
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&scenario=choreo-transfer');
    await expect(page.getByTestId('smart-transfer-drone').first()).toBeVisible();

    for (const [preset, expectedMode] of [
      ['mega', 'standard'],
      ['quad', 'compact'],
      ['lshape', 'compact'],
    ] as const) {
      await page.goto(`./?freeze=1&clock=09:42&theme=watercolor&preset=${preset}`);
      await expect(page.getByTestId('output-outbox-station')).toHaveCount(1);
      await expect(page.getByTestId('output-outbox-station')).toHaveAttribute(
        'data-layout-mode',
        expectedMode,
      );
    }

    // 4. Collective Celebrations across 3 themes + 1024x664 + 59px safe-area insets
    for (const theme of ['daylight', 'cyber', 'watercolor'] as const) {
      await page.goto(`./?freeze=1&clock=09:42&theme=${theme}&scenario=choreo-celebrate`);
      await expect(page.getByTestId('celebration-effect').first()).toBeVisible();
      await expect(page.locator('[data-celebration-kind="drone_crown"]').first()).toBeVisible();
      await expect(page.locator('#isoSvg g.iso-agent[data-spotlight-dimmed="true"]')).toHaveCount(0);
    }

    await page.setViewportSize({ width: 1024, height: 664 });
    await page.goto('./?freeze=1&clock=09:42&theme=cyber&scenario=choreo-comms&replay=1');
    await page.addStyleTag({
      content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 + 59px choreo-comms');

    await assertZeroEmojiInRenderedDom(page, 'Desktop Issue #47 Version D');
    await assertZeroCjkInRenderedDom(page, 'Desktop Issue #47 Version D');
    expect(errors).toEqual([]);
  });

  test('Issue #38 Option A Runtime Chrome: zero network calls by default & pairwise non-overlap across 1440x900 and 1024x664 + 59px', async ({
    page,
  }) => {
    const errors: string[] = [];
    const runtimeRequests: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('request', (req) => {
      if (req.url().includes('/api/runtime/')) {
        runtimeRequests.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./?freeze=1&clock=09:42&runtimeUrl=http://127.0.0.1:4174');
    await expect(page.getByTestId('runtime-pill')).toBeVisible();
    await expect(page.getByTestId('runtime-connection-popover')).toHaveCount(0);
    await page.waitForTimeout(250);
    expect(runtimeRequests).toEqual([]);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 default Demo OFF');

    // Open runtime popover -> mutually excludes Squad drawer, zero overlap
    await page.getByTestId('runtime-pill').click();
    await expect(page.getByTestId('runtime-connection-popover')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 runtime-connection-popover open');

    // Opening Squads closes runtime popover without overlap
    await page.getByTestId('desktop-squad-toggle').click();
    await expect(page.getByTestId('desktop-squad-drawer')).toBeVisible();
    await expect(page.getByTestId('runtime-connection-popover')).toHaveCount(0);
    await assertZeroDesktopSurfaceOverlap(page, '1440x900 squad drawer below runtime-pill');

    // Tight 1024x664 + 59px landscape safe-area inset with runtime popover open
    await page.setViewportSize({ width: 1024, height: 664 });
    await page.goto('./?freeze=1&clock=09:42');
    await page.addStyleTag({
      content: ':root{--safe-area-left:59px!important;--safe-area-right:59px!important}',
    });
    await page.getByTestId('runtime-pill').click();
    await expect(page.getByTestId('runtime-connection-popover')).toBeVisible();
    await assertZeroDesktopSurfaceOverlap(page, '1024x664 + 59px runtime-connection-popover');

    expect(runtimeRequests).toEqual([]);
    expect(errors).toEqual([]);
  });
});
