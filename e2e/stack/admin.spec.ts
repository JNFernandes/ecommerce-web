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
  expect,
  orderRow,
  orderRows,
  signInAt,
  submitSignIn,
  test,
} from '../support/stack';

/**
 * The admin area and its boundary on the real platform (the constitution's "admin sign-in"
 * critical flow): the seeded administrator (ADMIN_EMAIL / ADMIN_PASSWORD) reaches the AI usage;
 * a customer reaches no admin data, and sees only their own orders.
 */

// This file signs in as the real administrator, whose password is a secret: no trace (a trace keeps
// request bodies). Playwright sets tracing per file, so it is off for the whole file; failures
// still get a screenshot and a video (the password field is masked there).
test.use({ trace: 'off' });

test.describe('administrator', () => {
  test('should_show_the_admin_link_and_the_ai_usage_totals', async ({ page }) => {
    const admin = adminCredentials();
    test.skip(admin === null, ADMIN_SKIP_REASON);
    if (admin === null) return;

    await page.goto('/sign-in');
    await submitSignIn(page, admin);
    const adminLink = page.getByRole('link', { name: 'Admin', exact: true });
    await expect(adminLink).toBeVisible();
    await adminLink.click();
    await expect(page).toHaveURL('/admin');
    await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();

    await page
      .getByRole('navigation', { name: 'Admin' })
      .getByRole('link', { name: 'AI usage' })
      .click();
    await expect(page).toHaveURL(/\/admin\/ai-usage/);
    await expect(page.getByRole('heading', { level: 1, name: 'AI usage' })).toBeVisible();
    // The totals tiles and the per-day table, whatever the numbers are.
    for (const tile of ['Calls', 'Estimated cost']) {
      await expect(page.getByRole('main').getByText(tile, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByRole('table', { name: 'Usage by day' })).toBeVisible();
    await expect(page.getByRole('heading', { name: "We couldn't load this page" })).toHaveCount(0);
  });
});

test('should_refuse_a_customer_the_admin_area_without_any_admin_data', async ({ page }) => {
  const customer = await newCustomer('Not admin');
  const adminRequests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    const body = request.postData() ?? '';
    if (url.pathname.startsWith('/api/ai/usage') || body.includes('AdminOrders')) {
      adminRequests.push(url.pathname);
    }
  });

  await signInAt(page, '/admin', customer.credentials);
  await expect(
    page.getByRole('heading', { level: 1, name: 'You do not have access' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);
  await expect(page.getByRole('table')).toHaveCount(0);
  expect(adminRequests).toEqual([]);
});

test('should_list_only_the_customers_own_orders', async ({ page }) => {
  const [product] = pickProducts(await catalog(), 1);
  if (!product) throw new Error('No orderable product');
  const me = await newCustomer('Owner');
  const someoneElse = await newCustomer('Someone else');
  const mine = await placeOrder(me.token, [{ product, quantity: 1 }]);
  const theirs = await placeOrder(someoneElse.token, [{ product, quantity: 1 }]);
  // Both are in the read model before the page reads it.
  await waitForOrderStatus(me.token, mine, 'CONFIRMED');
  await waitForOrderStatus(someoneElse.token, theirs, 'CONFIRMED');

  await signInAt(page, '/orders', me.credentials);
  await expect(orderRow(page, mine)).toBeVisible();
  await expect(orderRows(page)).toHaveCount(1);
  await expect(orderRow(page, theirs)).toHaveCount(0);
});
