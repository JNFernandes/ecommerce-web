import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { mockInventory } from './support/inventory';

test.beforeEach(async ({ page }) => {
  await mockInventory(page);
});

async function expectNoSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(blocking.map((v) => v.id)).toEqual([]);
}

test('should_render_the_shop_in_the_app_shell', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
  await expect(page).toHaveTitle('Shop | Parcel');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Parcel' })).toHaveAttribute(
    'href',
    '/',
  );
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shop' }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('5 products')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cart', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('should_offer_a_way_back_from_an_unknown_page', async ({ page }) => {
  await page.goto('/no/such/page');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page).toHaveTitle('Page not found | Parcel');
  await page.getByRole('link', { name: 'Go to the home page' }).click();
  await expect(page).toHaveURL('/');
  await expectNoSeriousA11yViolations(page);
});

test('should_not_serve_the_styleguide_in_production', async ({ page }) => {
  await page.goto('/styleguide');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
});

test('should_not_serve_the_demo_guide_without_demo_mode', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByText('5 products')).toBeVisible();
  await expect(page.locator('a[href="/demo"]')).toHaveCount(0);
});
