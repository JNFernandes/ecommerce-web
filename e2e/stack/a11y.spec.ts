import { expectNoSeriousAxeViolations } from '../support/a11y';
import {
  adminCredentials,
  catalog,
  newCustomer,
  pickProducts,
  placeOrder,
  waitForOrderStatus,
} from '../support/platform';
import {
  ADMIN_SKIP_REASON,
  bell,
  expect,
  navLink,
  orderRow,
  signInAt,
  test,
  type Page,
} from '../support/stack';

/**
 * axe on every main screen with real data (WCAG 2.2 AA, constitution VIII): fails on any serious
 * or critical violation, naming the screen. The session is in memory, so the signed-in screens are
 * reached by in-app navigation from one sign-in (a `goto` would sign out).
 */

// This file signs in as the real administrator, whose password is a secret: no trace (a trace keeps
// request bodies). Playwright sets tracing per file, so it is off for the whole file; failures
// still get a screenshot and a video (the password field is masked there).
test.use({ trace: 'off' });

/**
 * axe on `screen` once its colour transitions have finished: with real latency a control can still
 * be fading between states (the cart's Place order while stock is re-checked), and axe would
 * measure the contrast of an in-between colour. Waits on the browser's own `finished` promises.
 */
async function axe(page: Page, screen: string) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished),
    ),
  );
  await expectNoSeriousAxeViolations(page, screen);
}

test('should_have_no_serious_axe_violations_on_the_public_screens', async ({ page }) => {
  const [product] = await catalog();
  if (!product) throw new Error('The catalog is empty');

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Add .+ to cart$/ }).first()).toBeVisible();
  await axe(page, 'shop');

  await page.goto(`/products/${encodeURIComponent(product.id)}`);
  await expect(page.getByRole('heading', { level: 1, name: product.name })).toBeVisible();
  await axe(page, 'product');

  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await axe(page, 'sign-in');

  await page.goto('/register');
  await expect(page.getByRole('heading', { level: 1, name: 'Create an account' })).toBeVisible();
  await axe(page, 'register');
});

test('should_have_no_serious_axe_violations_on_the_customer_screens', async ({ page }) => {
  const [product] = pickProducts(await catalog(), 1);
  if (!product) throw new Error('No orderable product');
  const customer = await newCustomer('Accessibility');
  const orderId = await placeOrder(customer.token, [{ product, quantity: 1 }]);
  await waitForOrderStatus(customer.token, orderId, 'CONFIRMED');

  await signInAt(page, '/', customer.credentials);
  await page.getByRole('button', { name: `Add ${product.name} to cart` }).click();
  await page.getByRole('link', { name: 'Cart, 1 item' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your cart' })).toBeVisible();
  await axe(page, 'cart');

  await navLink(page, 'Orders').click();
  await expect(orderRow(page, orderId)).toBeVisible();
  await axe(page, 'orders');

  await orderRow(page, orderId).click();
  await expect(page.getByRole('list', { name: 'Order timeline' })).toBeVisible();
  await axe(page, 'order detail');

  await bell(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
  await axe(page, 'notifications');

  await page.getByRole('main').getByRole('listitem').first().getByRole('link').first().click();
  await expect(page.getByRole('link', { name: 'View order' }).first()).toBeVisible();
  await axe(page, 'notification detail');

  await page.getByRole('link', { name: 'Ask assistant' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Order assistant' })).toBeVisible();
  await axe(page, 'assistant');
});

test.describe('administrator', () => {
  test('should_have_no_serious_axe_violations_on_the_admin_screens', async ({ page }) => {
    const admin = adminCredentials();
    test.skip(admin === null, ADMIN_SKIP_REASON);
    if (admin === null) return;

    await signInAt(page, '/admin', admin);
    await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
    await axe(page, 'admin overview');

    const adminNav = page.getByRole('navigation', { name: 'Admin' });
    await adminNav.getByRole('link', { name: 'Orders' }).click();
    const rows = page.getByRole('region', { name: 'All orders table' }).locator('tbody tr');
    await expect(rows.first()).toBeVisible();
    await axe(page, 'admin orders');

    await rows.first().getByRole('link').click();
    await expect(page.getByRole('region', { name: 'Order items table' })).toBeVisible();
    await axe(page, 'admin order');

    await adminNav.getByRole('link', { name: 'AI usage' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'AI usage' })).toBeVisible();
    await axe(page, 'admin AI usage');
  });
});
