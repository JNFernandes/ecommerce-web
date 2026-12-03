import { expect, type Page } from '@playwright/test';

/**
 * Identity mocked with `page.route` and obviously fake fixtures shaped like
 * `ecommerce-identity/README.md`; no backend is needed.
 */

export const CUSTOMER = {
  id: 'user-fake-1',
  customerId: 'customer-fake-1',
  email: 'customer@example.test',
  name: 'Ada Lovelace',
  roles: ['CUSTOMER'],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
};

export const ADMIN = {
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

export interface IdentityMock {
  readonly profile?: typeof CUSTOMER | typeof ADMIN;
  readonly refreshStatus?: number;
}

/**
 * Answers every Identity endpoint; returns the logout request bodies it saw. Every signed-in page
 * reads the notifications head for the header badge (US-05), so an empty notification list is
 * served too; a spec that mocks Notifications after this call overrides it (the route registered
 * last wins). Without it the read would reach the dev proxy, and a `401` there ends the session.
 */
export async function mockIdentity(
  page: Page,
  { profile = CUSTOMER, refreshStatus }: IdentityMock = {},
) {
  const logouts: unknown[] = [];
  await page.route('**/api/notifications**', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { items: [], total: 0, limit: 20, offset: 0 } })
      : route.fallback(),
  );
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

/** Fills and submits the sign-in form, which must already be on screen. */
export async function signInWithForm(page: Page, email = CUSTOMER.email) {
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('fake password 1');
  await page.getByRole('button', { name: 'Sign in' }).click();
}
