import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mockInventory } from './support/inventory';

/**
 * US-01 against the production build. Identity is mocked with `page.route` and obviously fake
 * fixtures shaped like `ecommerce-identity/README.md`; no backend is needed.
 */

const CUSTOMER = {
  id: 'user-fake-1',
  customerId: 'customer-fake-1',
  email: 'customer@example.test',
  name: 'Ada Lovelace',
  roles: ['CUSTOMER'],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
};

const ADMIN = {
  id: 'user-fake-admin',
  email: 'admin@example.test',
  name: 'Grace Hopper',
  roles: ['ADMIN'],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
};

const TOKENS = {
  accessToken: 'fake-access-token-1',
  refreshToken: 'fake-refresh-token-1',
  tokenType: 'Bearer',
  expiresIn: 900,
};

const SESSION_ENDED = 'Your session ended. Sign in to continue.';

interface IdentityMock {
  readonly profile?: typeof CUSTOMER | typeof ADMIN;
  readonly refreshStatus?: number;
}

/** Answers every Identity endpoint; returns the logout request bodies it saw. */
async function mockIdentity(page: Page, { profile = CUSTOMER, refreshStatus }: IdentityMock = {}) {
  const logouts: unknown[] = [];
  await page.route('**/api/identity/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/auth/login')) return route.fulfill({ json: TOKENS });
    if (path.endsWith('/users/me')) return route.fulfill({ json: profile });
    if (path.endsWith('/auth/register')) {
      return route.fulfill({
        status: 201,
        json: {
          id: CUSTOMER.id,
          customerId: CUSTOMER.customerId,
          email: CUSTOMER.email,
          name: CUSTOMER.name,
          roles: ['CUSTOMER'],
          createdAt: CUSTOMER.createdAt,
        },
      });
    }
    if (path.endsWith('/auth/refresh')) {
      return refreshStatus === undefined
        ? route.fulfill({ json: { ...TOKENS, accessToken: 'fake-access-token-2' } })
        : route.fulfill({ status: refreshStatus, json: { message: 'fake error' } });
    }
    if (path.endsWith('/auth/logout')) {
      logouts.push(request.postDataJSON());
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: { message: 'fake not found' } });
  });
  return { logouts };
}

// The Shop is the home page: every flow that lands on `/` reads the catalog.
test.beforeEach(async ({ page }) => {
  await mockInventory(page);
});

async function expectNoSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(blocking.map((v) => `${v.id} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}

async function signInWithForm(page: Page, email = CUSTOMER.email) {
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('fake password 1');
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('should_sign_in_from_a_deep_link_and_land_on_the_exact_return_path', async ({ page }) => {
  await mockIdentity(page);
  await page.goto('/orders?page=2#top');
  await expect(page).toHaveURL('/sign-in?returnTo=%2Forders%3Fpage%3D2%23top');
  await expectNoSeriousA11yViolations(page);
  await signInWithForm(page);
  await expect(page).toHaveURL('/orders?page=2#top');
  await expect(page.getByRole('heading', { level: 1, name: 'Your orders' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
});

test('should_ignore_an_absolute_return_path', async ({ page }) => {
  await mockIdentity(page);
  await page.goto('/sign-in?returnTo=https://evil.example');
  await signInWithForm(page);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
});

test('should_show_an_administrator_the_admin_area', async ({ page }) => {
  await mockIdentity(page, { profile: ADMIN });
  await page.goto('/sign-in');
  await signInWithForm(page, ADMIN.email);
  await page.getByRole('link', { name: 'Admin' }).click();
  await expect(page).toHaveURL('/admin');
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveAttribute('aria-current', 'page');
  await expectNoSeriousA11yViolations(page);
});

test('should_tell_a_customer_they_have_no_access_to_admin', async ({ page }) => {
  await mockIdentity(page);
  await page.goto('/sign-in?returnTo=%2Fadmin');
  await signInWithForm(page);
  await expect(page).toHaveURL('/admin');
  await expect(
    page.getByRole('heading', { level: 1, name: 'You do not have access' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to the home page' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('should_create_an_account_and_be_signed_in', async ({ page }) => {
  await mockIdentity(page);
  await page.goto('/register?returnTo=%2Fcart');
  await expect(page.getByRole('heading', { level: 1, name: 'Create an account' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByLabel('Name').fill(CUSTOMER.name);
  await page.getByLabel('Email').fill(CUSTOMER.email);
  await page.getByLabel('Password').fill('fake password 1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL('/cart');
  await expect(
    page.getByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' }),
  ).toBeVisible();
});

test('should_sign_out_by_keyboard_and_show_the_toast', async ({ page }) => {
  const { logouts } = await mockIdentity(page);
  await page.goto('/sign-in?returnTo=%2Forders');
  await signInWithForm(page);
  await expect(page).toHaveURL('/orders');

  await page.getByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL('/');
  await expect(page.getByText("You're signed out")).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText(SESSION_ENDED)).toHaveCount(0);
  await expect.poll(() => logouts).toEqual([{ refreshToken: 'fake-refresh-token-1' }]);
});

test('should_end_the_session_on_reload_without_a_notice', async ({ page }) => {
  await mockIdentity(page);
  await page.goto('/sign-in?returnTo=%2Forders');
  await signInWithForm(page);
  await expect(page).toHaveURL('/orders');
  await page.reload();
  await expect(page).toHaveURL('/sign-in?returnTo=%2Forders');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expect(page.getByText(SESSION_ENDED)).toHaveCount(0);
});

test('should_show_the_session_ended_notice_once_when_renewal_is_refused', async ({ page }) => {
  await page.clock.install();
  await mockIdentity(page, { refreshStatus: 401 });
  await page.goto('/sign-in?returnTo=%2Forders%3Fpage%3D2');
  await signInWithForm(page);
  await expect(page).toHaveURL('/orders?page=2');

  // Renewal is due a minute before the 15-minute expiry; Identity refuses it.
  await page.clock.fastForward('14:00');
  await expect(page).toHaveURL('/sign-in?returnTo=%2Forders%3Fpage%3D2');
  await expect(page.getByText(SESSION_ENDED)).toHaveCount(1);

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shop' }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expect(page.getByText(SESSION_ENDED)).toHaveCount(0);
});

test('should_not_scroll_sideways_at_360_px', async ({ page }) => {
  await mockIdentity(page, { profile: ADMIN });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/sign-in');
  const noSidewaysScroll = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
  expect(await noSidewaysScroll()).toBe(true);
  await signInWithForm(page, ADMIN.email);
  await expect(
    page.getByRole('button', { name: 'Account menu for Grace Hopper, initials GH' }),
  ).toBeVisible();
  expect(await noSidewaysScroll()).toBe(true);
  await page.getByRole('button', { name: 'Account menu for Grace Hopper, initials GH' }).click();
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
  expect(await noSidewaysScroll()).toBe(true);
  await expectNoSeriousA11yViolations(page);
});

test('should_keep_tokens_and_email_out_of_storage_cookies_and_the_url', async ({ page }) => {
  await mockIdentity(page);
  await page.goto('/sign-in?returnTo=%2Forders');
  await signInWithForm(page);
  await expect(page).toHaveURL('/orders');
  const stored = await page.evaluate(() => {
    const dump = (storage: Storage) =>
      JSON.stringify(
        Array.from({ length: storage.length }, (_, i) => {
          const key = storage.key(i) ?? '';
          return [key, storage.getItem(key)];
        }),
      );
    return {
      local: dump(localStorage),
      session: dump(sessionStorage),
      cookies: document.cookie,
      url: location.href,
    };
  });
  for (const value of Object.values(stored)) {
    expect(value).not.toMatch(/fake-access-token|fake-refresh-token|example\.test/);
  }
  const cookies = await page.context().cookies();
  expect(JSON.stringify(cookies)).not.toMatch(/fake-access-token|fake-refresh-token|example\.test/);
});
