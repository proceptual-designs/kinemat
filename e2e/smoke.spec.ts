import { expect, test } from '@playwright/test';

test('shows the Home screen with no horizontal page scroll', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Kinemat' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New project' })).toBeAttached(); // opens the New project screen
  await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible();
  const overflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflows).toBe(false);
});
