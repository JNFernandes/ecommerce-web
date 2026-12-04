import { expect, test, type Page } from './support/test';
import { mockAdminOrders, mockUsage } from './support/admin';
import { mockAssistant } from './support/assistant';
import { ADMIN, CUSTOMER, mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';
import { mockNotificationsFeed } from './support/notifications';
import { mockOrderReads, mockOrders, ORDER_IDS, PLACED_ORDER_ID } from './support/orders';

/**
 * US-08 US3 (research R5): deep links, return paths and the browser Back button in a real
 * history stack, plus the skip link and `aria-current`. Every service is mocked.
 */

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const adminNav = (page: Page) => page.getByRole('navigation', { name: 'Admin' });

test.describe('deep links while signed out', () => {
  const cases: readonly {
    readonly name: string;
    readonly path: string;
    readonly profile: typeof CUSTOMER | typeof ADMIN;
    readonly mocks: (page: Page) => Promise<unknown>;
  }[] = [
    {
      name: 'order detail with a query',
      path: `/orders/${ORDER_IDS.confirmed}?from=deep-link`,
      profile: CUSTOMER,
      mocks: async (page) => {
        await mockInventory(page);
        await mockOrderReads(page, { autoConfirm: false });
      },
    },
    {
      name: 'notifications',
      path: '/notifications',
      profile: CUSTOMER,
      mocks: (page) => mockNotificationsFeed(page),
    },
    { name: 'cart', path: '/cart', profile: CUSTOMER, mocks: (page) => mockInventory(page) },
    {
      name: 'assistant',
      path: '/assistant',
      profile: CUSTOMER,
      mocks: (page) => mockAssistant(page),
    },
    {
      name: 'admin AI usage with its range',
      path: '/admin/ai-usage?from=2026-11-01&to=2026-11-30&groupBy=model',
      profile: ADMIN,
      mocks: (page) => mockUsage(page),
    },
  ];

  for (const { name, path, profile, mocks } of cases) {
    test(`should_land_on_the_exact_${name.replaceAll(' ', '_')}_address_after_sign_in`, async ({
      page,
    }) => {
      await mockIdentity(page, { profile });
      await mocks(page);
      await page.goto(path);
      await expect(page).toHaveURL(`/sign-in?returnTo=${encodeURIComponent(path)}`);
      await signInWithForm(page, profile.email);
      await expect(page).toHaveURL(path);
    });
  }

  for (const returnTo of ['https://evil.example', '//evil.example']) {
    test(`should_land_home_for_the_return_address_${returnTo}`, async ({ page }) => {
      await mockIdentity(page);
      await mockInventory(page);
      await page.goto(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
      await signInWithForm(page);
      await expect(page).toHaveURL('/');
      await expect(page.getByText('5 products')).toBeVisible();
    });
  }
});

test.describe('the Back button', () => {
  test('should_never_return_to_sign_in_after_signing_in', async ({ page }) => {
    await mockIdentity(page);
    await mockInventory(page);
    await mockOrderReads(page, { autoConfirm: false });
    await page.goto('/');
    await expect(page.getByText('5 products')).toBeVisible();
    await page.goto('/orders');
    await signInWithForm(page);
    await expect(page).toHaveURL('/orders');
    await page.goBack();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toHaveCount(0);
  });

  test('should_show_no_signed_in_data_after_signing_out', async ({ page }) => {
    await mockIdentity(page);
    await mockInventory(page);
    await mockOrderReads(page, { autoConfirm: false });
    await page.goto('/sign-in?returnTo=%2Forders');
    await signInWithForm(page);
    await expect(page).toHaveURL('/orders');
    await expect(page.getByRole('heading', { level: 1, name: 'Your orders' })).toBeVisible();

    await page.getByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL('/');

    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Your orders' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Account menu/ })).toHaveCount(0);
  });

  test('should_never_resubmit_an_order_when_going_back_after_placing_it', async ({ page }) => {
    await mockIdentity(page);
    await mockInventory(page);
    await mockOrderReads(page, { autoConfirm: false });
    const orders = await mockOrders(page, { place: 'created' });
    await page.goto('/sign-in');
    await signInWithForm(page);
    await expect(page.getByText('5 products')).toBeVisible();

    await page.getByRole('button', { name: 'Add Wireless Mouse to cart' }).click();
    await page.getByRole('link', { name: /^Cart, \d+ items?$/ }).click();
    const place = page
      .getByRole('region', { name: 'Order summary' })
      .getByRole('button', { name: 'Place order' });
    await expect(place).toBeEnabled();
    await place.click();
    await expect(page).toHaveURL(`/orders/placed/${PLACED_ORDER_ID}`);

    await mainNav(page).getByRole('link', { name: 'Orders' }).click();
    await expect(page).toHaveURL('/orders');
    await page.goBack();
    await expect(page).toHaveURL(`/orders/placed/${PLACED_ORDER_ID}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Order placed' })).toBeVisible();
    // The cart entry was replaced by the placed screen: Back never shows the review again.
    await page.goBack();
    await expect(page).not.toHaveURL('/cart');
    expect(orders.placeRequests).toHaveLength(1);
  });

  test('should_step_back_through_the_admin_sub_navigation', async ({ page }) => {
    await mockIdentity(page, { profile: ADMIN });
    await mockAdminOrders(page);
    await mockUsage(page);
    await page.goto('/sign-in?returnTo=%2Fadmin');
    await signInWithForm(page, ADMIN.email);
    await expect(page).toHaveURL('/admin');

    await adminNav(page).getByRole('link', { name: 'Orders' }).click();
    await expect(page).toHaveURL('/admin/orders');
    await adminNav(page).getByRole('link', { name: 'AI usage' }).click();
    await expect(page).toHaveURL('/admin/ai-usage');

    await page.goBack();
    await expect(page).toHaveURL('/admin/orders');
    await expect(adminNav(page).getByRole('link', { name: 'Orders' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await page.goBack();
    await expect(page).toHaveURL('/admin');
    await expect(adminNav(page).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

test.describe('orientation', () => {
  test('should_show_the_skip_link_on_the_first_tab_and_focus_main_on_enter', async ({ page }) => {
    await mockInventory(page);
    await page.goto('/');
    await expect(page.getByText('5 products')).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('should_mark_exactly_one_current_item_in_the_header_and_admin_navigation', async ({
    page,
  }) => {
    await mockIdentity(page, { profile: ADMIN });
    await mockAdminOrders(page);
    await mockUsage(page);
    await page.goto('/sign-in?returnTo=%2Fadmin%2Forders');
    await signInWithForm(page, ADMIN.email);
    await expect(page).toHaveURL('/admin/orders');

    await expect(page.getByRole('banner').locator('[aria-current="page"]')).toHaveCount(1);
    await expect(adminNav(page).locator('[aria-current="page"]')).toHaveCount(1);
    await expect(adminNav(page).locator('[aria-current="page"]')).toHaveText('Orders');
  });
});
