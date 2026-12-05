import { expect, test } from '@playwright/test';

test.describe('mobile landscape enforcement and touch layout', () => {
  test('activates forced-landscape fallback in portrait on coarse touch device (iPhone profile)', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx.newPage();
    await page.goto('/');

    // In portrait on a mobile touch profile, forced-landscape wrapper rotates to landscape
    const shell = page.locator('[data-view-rotated]');
    await expect(shell).toHaveAttribute('data-view-rotated', 'true');

    // Start solo game & verify canvas + HUD render cleanly
    await page.getByRole('button', { name: 'Start Game' }).tap();
    await expect(page.getByText(/Turn #1/)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('canvas')).toBeVisible();

    await ctx.close();
  });

  test('renders unrotated compact landscape layout when held in landscape (Pixel profile)', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width: 915, height: 412 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx.newPage();
    await page.goto('/');

    const shell = page.locator('[data-view-rotated]');
    await expect(shell).toHaveAttribute('data-view-rotated', 'false');

    await page.getByRole('button', { name: 'Start Game' }).tap();
    await expect(page.getByText(/Turn #1/)).toBeVisible({ timeout: 15_000 });

    // Roll button is at least 48px tall for comfortable thumb play
    const rollBtn = page.getByRole('button', { name: /Roll Dice/i });
    const box = await rollBtn.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(48);

    await ctx.close();
  });
});
