import type { Page } from '@playwright/test';

/**
 * The five seeded products of `ecommerce-inventory/README.md` (specs/002-catalog/contracts/
 * inventory-api.md), served with `page.route` so no backend is needed.
 */
export const SEEDED_PRODUCTS = [
  { id: 'SKU-001', name: 'Wireless Mouse', availableQuantity: 10 },
  { id: 'SKU-002', name: 'Mechanical Keyboard', availableQuantity: 25 },
  { id: 'SKU-003', name: 'USB-C Hub', availableQuantity: 100 },
  { id: 'SKU-004', name: '27-inch Monitor', availableQuantity: 5 },
  { id: 'SKU-005', name: 'Webcam HD', availableQuantity: 0 },
] as const;

/**
 * Answers `GET /api/inventory/products` and `GET /api/inventory/products/{id}` (unknown id → `404`
 * problem detail). Returns the `Authorization` header of every catalog request it saw.
 */
export async function mockInventory(page: Page) {
  const authorization: (string | undefined)[] = [];
  await page.route('**/api/inventory/products**', async (route) => {
    const request = route.request();
    authorization.push(request.headers().authorization);
    const url = new URL(request.url());
    const match = /\/api\/inventory\/products\/([^/]+)$/.exec(url.pathname);
    if (!match) {
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const offset = Number(url.searchParams.get('offset') ?? 0);
      return route.fulfill({
        json: {
          items: SEEDED_PRODUCTS.slice(offset, offset + limit),
          total: SEEDED_PRODUCTS.length,
          limit,
          offset,
        },
      });
    }
    const id = decodeURIComponent(match[1] ?? '');
    const product = SEEDED_PRODUCTS.find((item) => item.id === id);
    if (product) return route.fulfill({ json: product });
    return route.fulfill({
      status: 404,
      contentType: 'application/problem+json',
      body: JSON.stringify({ type: 'about:blank', title: 'Not Found', status: 404 }),
    });
  });
  return { authorization };
}
