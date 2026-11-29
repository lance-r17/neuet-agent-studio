import { expect, test } from '@playwright/test';

test.describe('Step 2+ 1:1 Parity & Reference Assets Verification', () => {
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

  test('matches initial DOM state & metrics 1:1 against legacy-workspace-step2.html', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const reactPage = await ctx.newPage();
    const legacyPage = await ctx.newPage();

    const reactErrors: string[] = [];
    reactPage.on('pageerror', (err) => reactErrors.push(err.message));

    await Promise.all([
      reactPage.goto('./'),
      legacyPage.goto('reference/legacy-workspace-step2.html'),
    ]);

    const selectors = [
      '#stageTeamTitle',
      '#stageSubtitle',
      '#activeAgentCountPill',
      '#activeRoomCountTag',
      '#synergyDexBtnLabel',
      '#holoModeLabel',
      '#inspTitle',
      '#inspStateBadge',
      '#bottomAgentName',
    ];

    for (const sel of selectors) {
      const reactTxt = (await reactPage.locator(sel).textContent())?.trim();
      const legacyTxt = (await legacyPage.locator(sel).textContent())?.trim();
      expect(reactTxt, `Selector ${sel} should match legacy HTML`).toBe(legacyTxt);
    }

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
    await page.getByRole('button', { name: '☕ Coffee' }).first().click();
    await page.locator('#agentLabelLayer [data-agent="miro"]').click();
    await expect(page.locator('#inspTitle')).toContainText('Miro · AGENT 2');
  });
});
