import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('should_render_the_app_shell_without_a_backend', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('main')).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
  ).toEqual([]);
});
