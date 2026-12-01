import { expect, test, type Page } from '@playwright/test';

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

async function assertNoHorizontalOverflowAndUniqueIds(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const bodyOverflow = document.body.scrollWidth - window.innerWidth;
    const seen = new Map<string, number>();
    for (const el of Array.from(document.querySelectorAll('[id]'))) {
      seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    }
    const duplicateIds = Array.from(seen.entries())
      .filter(([, count]) => count > 1)
      .map(([id, count]) => `${id}:${count}`);
    return { docOverflow, bodyOverflow, duplicateIds };
  });

  expect(metrics.docOverflow, `Zero document horizontal overflow (${label})`).toBeLessThanOrEqual(0);
  expect(metrics.bodyOverflow, `Zero body horizontal overflow (${label})`).toBeLessThanOrEqual(0);
  expect(metrics.duplicateIds, `Zero duplicate HTML IDs (${label})`).toEqual([]);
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
  test('mounts mobile shell at 390x844 with zero overflow, 5-slot center-hero dock, and Stage re-tap recenter', async ({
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

    // Verify 5-slot symmetrical dock order
    const dockButtons = page.locator('[data-testid="mobile-dock"] button');
    await expect(dockButtons).toHaveCount(5);
    await expect(dockButtons.nth(0)).toHaveAttribute('data-testid', 'dock-squads');
    await expect(dockButtons.nth(1)).toHaveAttribute('data-testid', 'dock-build');
    await expect(dockButtons.nth(2)).toHaveAttribute('data-testid', 'dock-stage');
    await expect(dockButtons.nth(3)).toHaveAttribute('data-testid', 'dock-agent');
    await expect(dockButtons.nth(4)).toHaveAttribute('data-testid', 'dock-dex');

    // Navigate across Squads, Agent, Dex, Build -> sheet opens and zero emojis / zero overflow hold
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

    await page.getByTestId('dock-dex').tap();
    await expect(viewport).toHaveAttribute('data-mobile-tab', 'dex');
    await expect(page.locator('#synergyDexGrid')).toBeVisible();
    await assertZeroEmojiInDom(page, 'synergy dex sheet');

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

  test('supports floor tap (collapsed) vs Agent/Prop tap (peek -> half) choreography without touch hover tooltips', async ({
    page,
  }) => {
    await page.goto('./');
    const viewport = page.locator('#stageViewport');

    // 1. Tap unselected Agent on stage -> selects Miro and opens peek strip
    await page.getByTestId('stage-agent-miro').dispatchEvent('click');
    await expect(viewport).toHaveAttribute('data-selected-agent', 'miro');
    await expect(viewport).toHaveAttribute('data-sheet-detent', 'peek');
    await expect(page.locator('#inspTitle')).toContainText('Miro · AGENT 2');
    await expect(page.locator('#inspStateBadge')).toBeVisible();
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

    // Step zoom down first so upward pinch has headroom below PORTRAIT_MAX_ZOOM (1.85)
    await page.getByTestId('mobile-zoom-out').tap();
    await page.getByTestId('mobile-zoom-out').tap();
    await page.getByTestId('mobile-zoom-out').tap();

    const beforePinch = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );

    // Synthetic 2-pointer pinch spread on #stageViewport
    await page.evaluate(() => {
      const vp = document.getElementById('stageViewport')!;
      vp.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 11,
          pointerType: 'touch',
          clientX: 155,
          clientY: 360,
          bubbles: true,
        }),
      );
      vp.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 12,
          pointerType: 'touch',
          clientX: 235,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 11,
          pointerType: 'touch',
          clientX: 110,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 12,
          pointerType: 'touch',
          clientX: 280,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 11,
          pointerType: 'touch',
          clientX: 110,
          clientY: 360,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 12,
          pointerType: 'touch',
          clientX: 280,
          clientY: 360,
          bubbles: true,
        }),
      );
    });

    const afterPinch = parseCameraTransform(
      await page.locator('#cameraGroup').getAttribute('transform'),
    );
    expect(afterPinch.scale).toBeGreaterThan(beforePinch.scale);
    expect(afterPinch.scale).toBeLessThanOrEqual(1.85);
  });
});
