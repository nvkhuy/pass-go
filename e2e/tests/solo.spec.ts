import { expect, test } from '@playwright/test';

test('single-player 3D game: start solo, roll dice, autosave & resume after reload', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Pass Go/i })).toBeVisible();

  // Start a solo game
  await page.getByRole('button', { name: 'Start Game' }).click();

  // Turn #1 HUD appears and Roll Dice becomes enabled once WASM worker boots
  await expect(page.getByText(/Turn #1/)).toBeVisible();
  const rollBtn = page.getByRole('button', { name: /Roll Dice/i });
  await expect(rollBtn).toBeEnabled({ timeout: 15_000 });

  // Enable Skip Animations & Fast Bots for snappy E2E execution
  const fastBtn = page.getByRole('button', { name: /Fast/i });
  await fastBtn.click();
  const skipBtn = page.getByRole('button', { name: /Skip/i });
  await skipBtn.click();

  // Roll dice
  await rollBtn.click();

  // Either Buy, Auction, or End Turn appears after roll
  const buyBtn = page.getByRole('button', { name: /^Buy/i });
  const endBtn = page.getByRole('button', { name: /End Turn/i });
  await expect(buyBtn.or(endBtn)).toBeVisible({ timeout: 10_000 });
  if (await buyBtn.isVisible()) {
    await buyBtn.click();
  }

  // Reload mid-game and verify Resume Saved Game appears and restores the match
  await page.reload();
  const resumeBtn = page.getByRole('button', { name: /Resume Saved Game/i });
  await expect(resumeBtn).toBeVisible({ timeout: 10_000 });
  await resumeBtn.click();
  await expect(page.getByText(/Turn #/)).toBeVisible();

  // Canvas rendered cleanly without console or page errors
  await expect(page.locator('canvas')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
