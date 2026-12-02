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

async function assertMobileChromeNonOverlap(page: Page, label: string) {
  const topBarBox = await page.getByTestId('mobile-top-bar').boundingBox();
  const sheetBox = await page.getByTestId('snap-sheet').boundingBox();
  const dockBox = await page.getByTestId('mobile-dock').boundingBox();

  expect(topBarBox, `mobile-top-bar boundingBox (${label})`).not.toBeNull();
  expect(sheetBox, `snap-sheet boundingBox (${label})`).not.toBeNull();
  expect(dockBox, `mobile-dock boundingBox (${label})`).not.toBeNull();

  // Top bar and SnapSheet must not overlap vertically
  expect(
    sheetBox!.y,
    `snap-sheet top >= mobile-top-bar bottom (${label})`,
  ).toBeGreaterThanOrEqual(topBarBox!.y + topBarBox!.height - 1);

  // SnapSheet and MobileDock must not overlap vertically
  expect(
    sheetBox!.y + sheetBox!.height,
    `snap-sheet bottom <= mobile-dock top (${label})`,
  ).toBeLessThanOrEqual(dockBox!.y + 1);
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
        const bottomDispatchBar = page.getByTestId('quick-dispatch-bar');
        const bottomAgentLabel = page.locator('#bottomAgentName');
        await expect(bottomDispatchBar).toBeVisible();
        await expect(bottomAgentLabel).toBeVisible();

        const barBox = await bottomDispatchBar.boundingBox();
        const agentBox = await bottomAgentLabel.boundingBox();
        expect(barBox, `Desktop quick-dispatch bar exists on ${vp.label}`).not.toBeNull();
        expect(agentBox, `#bottomAgentName exists on ${vp.label}`).not.toBeNull();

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
