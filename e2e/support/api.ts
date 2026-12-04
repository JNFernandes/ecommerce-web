import type { Page } from '@playwright/test';

/**
 * The last-resort handler for `/api`: any request that no mock answered (or that a mock passed on
 * with `route.fallback()`) is aborted and recorded, so a test never reaches a real backend and an
 * unmocked call fails the test (specs/008 contracts/quality-ci.md). Playwright tries the most
 * recently registered route first, so this must be registered before the feature mocks.
 */
export async function guardUnmockedApi(page: Page): Promise<readonly string[]> {
  const unmocked: string[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    unmocked.push(`${request.method()} ${new URL(request.url()).pathname}`);
    await route.abort();
  });
  return unmocked;
}
