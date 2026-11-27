import { expect, test } from '@playwright/test';

test('shows the six steps with no horizontal page scroll', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Kinemat' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Steps' }).getByRole('button')).toHaveCount(6);
  const overflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflows).toBe(false);
});
