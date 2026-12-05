import { expect, test } from '@playwright/test';

test('two-browser multiplayer: create room, join via share link, start, play turns', async ({
  browser,
}) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  const errors: string[] = [];
  for (const p of [pageA, pageB]) {
    p.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    p.on('pageerror', (err) => errors.push(err.message));
  }

  // Player A creates a multiplayer room
  await pageA.goto('/');
  await pageA.locator('#player-name').fill('Alice');
  await pageA.getByRole('button', { name: 'Multiplayer' }).click();
  await pageA.getByRole('button', { name: 'Create Room' }).click();

  const codeEl = pageA.getByTestId('room-code');
  await expect(codeEl).toBeVisible({ timeout: 10_000 });
  const code = (await codeEl.textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);

  // Player B opens share link /r/CODE and joins
  await pageB.goto(`/r/${code}`);
  await pageB.locator('#player-name').fill('Bob');
  await pageB.getByRole('button', { name: 'Join Room' }).click();
  await expect(pageB.getByTestId('room-code')).toHaveText(code, { timeout: 10_000 });

  // Player B clicks Ready
  await pageB.getByRole('button', { name: 'Ready' }).click();

  // Player A starts the match
  const startBtn = pageA.getByRole('button', { name: 'Start Match' });
  await expect(startBtn).toBeEnabled({ timeout: 10_000 });
  await startBtn.click();

  // Both enter the 3D game at Turn #1
  await expect(pageA.getByText(/Turn #1/)).toBeVisible({ timeout: 10_000 });
  await expect(pageB.getByText(/Turn #1/)).toBeVisible({ timeout: 10_000 });

  // Enable Skip Animations on both so turn handoff is immediate in E2E
  await pageA.getByRole('button', { name: /Skip/i }).click();
  await pageB.getByRole('button', { name: /Skip/i }).click();

  // Player A rolls dice (Seat 0 goes first)
  const rollA = pageA.getByRole('button', { name: /Roll Dice/i });
  await expect(rollA).toBeEnabled({ timeout: 10_000 });
  await rollA.click();
  await expect(rollA).toBeDisabled({ timeout: 10_000 });

  // Handle Buy if landed on unowned property, then End Turn (or re-roll if doubles)
  for (let step = 0; step < 6; step++) {
    const buyA = pageA.getByRole('button', { name: /^Buy/i });
    const endA = pageA.getByRole('button', { name: /End Turn/i });
    const rollB = pageB.getByRole('button', { name: /Roll Dice/i });

    const state = await expect
      .poll(
        async () => {
          if (await buyA.isVisible()) return 'buy';
          if (await endA.isEnabled()) return 'end';
          if (await rollB.isEnabled()) return 'bob';
          if (await rollA.isEnabled()) return 'rollA';
          return 'wait';
        },
        { timeout: 10_000 },
      )
      .not.toBe('wait')
      .then(async () => {
        if (await buyA.isVisible()) return 'buy';
        if (await endA.isEnabled()) return 'end';
        if (await rollB.isEnabled()) return 'bob';
        return 'rollA';
      });

    if (state === 'buy') {
      await buyA.click();
      await expect(buyA).toBeHidden({ timeout: 10_000 });
    } else if (state === 'end') {
      await endA.click();
      await expect(endA).toBeDisabled({ timeout: 10_000 });
    } else if (state === 'bob') {
      await rollB.click();
      break;
    } else if (state === 'rollA') {
      await rollA.click();
      await expect(rollA).toBeDisabled({ timeout: 10_000 });
    }
  }

  // Verify Player B's action was reflected in both clients (Turn #2 visible)
  await expect(pageA.getByText(/Turn #2/)).toBeVisible({ timeout: 10_000 });
  await expect(pageB.getByText(/Turn #2/)).toBeVisible({ timeout: 10_000 });

  expect(errors).toEqual([]);
  await ctxA.close();
  await ctxB.close();
});
