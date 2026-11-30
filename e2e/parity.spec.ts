import { expect, test, type Page } from '@playwright/test';

const FORBIDDEN_EMOJI_PATTERN =
  '[\\u{1F000}-\\u{1FAFF}\\u2600-\\u27BF\\u2B00-\\u2BFF\\uFE0F\\u200D\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]';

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

test.describe('Step 2+ Structural Parity, Zero-Emoji UI & 3-Theme Lockstep Verification', () => {
  test('serves persisted reference HTML prototypes cleanly with zero runtime errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const resLegacy = await page.goto('reference/legacy-workspace-step2.html');
    expect(resLegacy?.status()).toBe(200);
    await expect(page.locator('#stageTeamTitle')).toHaveText('Marketing team');
    await expect(page.locator('#depthSortedLayer > g').first()).toBeVisible();

    const resBlueprint = await page.goto('reference/role-loadout-blueprints-v3.html');
    expect(resBlueprint?.status()).toBe(200);
    await expect(page.locator('#portraitGalleryGrid svg').first()).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('matches initial structural DOM state & metrics against legacy-workspace-step2.html', async ({
    browser,
  }) => {
    // NOTE: Following Issue #2 (Zero-Emoji Ligne Claire Vector SVG Kit & 10 Front Portraits),
    // parity against `legacy-workspace-step2.html` is structural parity, not glyph parity:
    // legacy Unicode emoji glyphs (e.g. inside `#bottomAgentName` and `#inspIcon`) are
    // intentionally replaced by declarative `<FrontPortraitSvg>` and `<VectorIconSvg>` SVGs.
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const reactPage = await ctx.newPage();
    const legacyPage = await ctx.newPage();

    const reactErrors: string[] = [];
    reactPage.on('pageerror', (err) => reactErrors.push(err.message));

    await Promise.all([
      reactPage.goto('./'),
      legacyPage.goto('reference/legacy-workspace-step2.html'),
    ]);

    const structuralSelectors = [
      '#stageTeamTitle',
      '#stageSubtitle',
      '#activeAgentCountPill',
      '#activeRoomCountTag',
      '#synergyDexBtnLabel',
      '#holoModeLabel',
      '#inspTitle',
      '#inspStateBadge',
    ];

    for (const sel of structuralSelectors) {
      const reactTxt = (await reactPage.locator(sel).textContent())?.trim();
      const legacyTxt = (await legacyPage.locator(sel).textContent())?.trim();
      expect(reactTxt, `Selector ${sel} should match legacy structural copy`).toBe(legacyTxt);
    }

    // `#bottomAgentName` preserves the `@Ara` handle while accompanying identity/role via SVG nodes
    await expect(reactPage.locator('#bottomAgentName')).toHaveText('@Ara');
    await expect(reactPage.locator('#inspIcon svg[data-portrait-agent="ara"]')).toBeVisible();

    expect(await reactPage.locator('body').getAttribute('data-theme')).toBe('cyber');
    expect(await legacyPage.locator('body').getAttribute('data-theme')).toBe('cyber');
    expect(reactErrors).toEqual([]);

    await ctx.close();
  });

  test('supports theme switching, presets, Space Edit room splicing, modals, and click-stable walking', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./');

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
    await page.locator('#topSpliceBtnText').click();
    await expect(page.locator('#editModeBanner')).toBeVisible();
    await page.locator('#snapGhostLayer .snap-slot').first().click();
    await expect(page.locator('#roomPickerPopover')).toBeVisible();
    await expect(page.locator('#pickerGrid button')).toHaveCount(6);
    await page.locator('#pickerGrid button').first().click();
    await expect(page.locator('#activeRoomCountTag')).toHaveText('7 ROOMS');
    await page.locator('#topSpliceBtnText').click();

    // 4. Manage Team Modal: deploy all 10 Ligne Claire agents
    await page.getByRole('button', { name: 'Manage team' }).click();
    await expect(page.locator('#manageTeamModal')).toBeVisible();
    await page.getByRole('button', { name: /Deploy All 10 Agents/ }).click();
    await expect(page.locator('#activeAgentCountPill')).toHaveText('10 / 10');
    await page.locator('#manageTeamModal').getByRole('button', { name: 'Done' }).click();

    // 5. Synergy Dex Modal: equip Bug Whisperer onto selected agent
    await page.locator('#synergyDexBtnLabel').click();
    await expect(page.locator('#synergyDexModal')).toBeVisible();
    await page.locator('#synergyDexGrid').getByText('Bug Whisperer').click();
    await expect(page.locator('#inspModule')).toContainText('Bug Whisperer');

    // 6. Dispatch agent to Coffee & select another agent mid-walk (verifies declarative SVG click stability)
    await page.getByRole('button', { name: 'Coffee' }).first().click();
    await expect(page.locator('#toastIcon svg[data-portrait-agent="ara"]')).toBeAttached();
    await page.locator('#agentLabelLayer [data-agent="miro"]').click();
    await expect(page.locator('#inspTitle')).toContainText('Miro · AGENT 2');
    await expect(page.locator('#toastIcon svg[data-portrait-agent="miro"]')).toBeAttached();
  });

  test('updates 2D FrontPortraitSvg and 2.5D isometric Agent sprites in lockstep across all 3 themes with zero emoji in rendered UI', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./');
    await assertZeroEmojiInRenderedDom(page, 'initial main view');

    // Verify Manage Team modal renders all 10 2D portraits and zero emojis, then deploy all 10 agents
    await page.getByRole('button', { name: 'Manage team' }).click();
    await expect(page.locator('#manageTeamModal')).toBeVisible();
    await expect(page.locator('#manageRosterGrid svg[data-portrait-agent]')).toHaveCount(10);
    await assertZeroEmojiInRenderedDom(page, 'Manage Team modal');
    await page.getByRole('button', { name: /Deploy All 10 Agents/ }).click();
    await page.locator('#manageTeamModal').getByRole('button', { name: 'Done' }).click();

    // Verify Synergy Dex modal & Space Edit Room Picker popover contain zero emojis
    await page.locator('#synergyDexBtnLabel').click();
    await expect(page.locator('#synergyDexModal')).toBeVisible();
    await assertZeroEmojiInRenderedDom(page, 'Synergy Compendium modal');
    await page.locator('#synergyDexModal').getByRole('button', { name: 'Back to Office' }).click();

    await page.locator('#topSpliceBtnText').click();
    await page.locator('#snapGhostLayer .snap-slot').first().click();
    await expect(page.locator('#roomPickerPopover')).toBeVisible();
    await assertZeroEmojiInRenderedDom(page, 'Space Edit & Room Picker popover');
    await page.locator('#topSpliceBtnText').click();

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
        expectBeret: true,
      },
    ] as const;

    for (const exp of themeExpectations) {
      await page.locator(`#themeBtn-${exp.theme}`).click();
      await expect(page.locator('body')).toHaveAttribute('data-theme', exp.theme);

      // 1. 2D FrontPortraitSvg in Inspector + Active Roster + Bottom @Agent pill update in lockstep
      const inspPortrait = page.locator('#inspIcon svg[data-portrait-agent="ara"]');
      await expect(inspPortrait).toHaveAttribute('data-theme', exp.theme);
      await expect(inspPortrait.locator(`rect[fill="${exp.ringBg}"][stroke="${exp.ink}"]`)).toHaveCount(1);
      await expect(inspPortrait.locator(`path[fill="${exp.araHair}"]`)).toHaveCount(1);
      await expect(inspPortrait.locator('rect[fill="#22d3ee"]')).toHaveCount(
        exp.expectHeadphones ? 2 : 0,
      );
      await expect(inspPortrait.locator('path[fill="#d97757"]')).toHaveCount(
        exp.expectBeret ? 1 : 0,
      );

      const rosterPortraits = page.locator('#activeRosterSidebar svg[data-portrait-agent]');
      await expect(rosterPortraits).toHaveCount(10);
      await expect(
        page.locator(`#activeRosterSidebar svg[data-portrait-agent][data-theme="${exp.theme}"]`),
      ).toHaveCount(10);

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
});
