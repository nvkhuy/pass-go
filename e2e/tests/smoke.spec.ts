import { expect, test } from '@playwright/test';

test('loads home page cleanly', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Pass Go')).toBeVisible();
});
