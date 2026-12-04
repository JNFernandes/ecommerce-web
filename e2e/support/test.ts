import { expect, test as base } from '@playwright/test';
import { guardUnmockedApi } from './api';

/**
 * Playwright's `test` with the `/api` guard on every page: the test fails when it sent any `/api`
 * request that no mock answered. Specs import `test` and `expect` from here.
 */
export const test = base.extend<{ unmockedApi: readonly string[] }>({
  unmockedApi: [
    async ({ page }, use) => {
      const unmocked = await guardUnmockedApi(page);
      await use(unmocked);
      expect(unmocked, 'unmocked /api requests').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export type { Locator, Page } from '@playwright/test';
