import type { Page } from '@playwright/test';

/**
 * The five seeded products of `ecommerce-inventory/README.md` (specs/002-catalog/contracts/
 * inventory-api.md), served with `page.route` so no backend is needed.
 */
export const SEEDED_PRODUCTS = [
  {
    id: 'SKU-001',
    name: 'Wireless Mouse',
    availableQuantity: 10,
    price: { amount: 24.99, currency: 'EUR' },
  },
  {
    id: 'SKU-002',
    name: 'Mechanical Keyboard',
    availableQuantity: 25,
    price: { amount: 89.9, currency: 'EUR' },
  },
  {
    id: 'SKU-003',
    name: 'USB-C Hub',
    availableQuantity: 100,
    price: { amount: 19.99, currency: 'EUR' },
  },
  {
    id: 'SKU-004',
    name: '27-inch Monitor',
    availableQuantity: 5,
    price: { amount: 229, currency: 'EUR' },
  },
  {
    id: 'SKU-005',
    name: 'Webcam HD',
    availableQuantity: 0,
    price: { amount: 49.5, currency: 'EUR' },
  },
] as const;

/** A product's stock override: a new `availableQuantity`, or `'gone'` for a `404`. */
export type StockOverride = number | 'gone';

/** A product's price override: a new `{ amount, currency }`, or `null` for no price. */
export type PriceOverride = { readonly amount: number; readonly currency: string } | null;

export interface InventoryMockOptions {
  /** Per-product overrides applied from the first request, keyed by product id. */
  readonly stock?: Readonly<Record<string, StockOverride>>;
  /** Per-product price overrides (e.g. another currency for a mixed cart), keyed by product id. */
  readonly prices?: Readonly<Record<string, PriceOverride>>;
}

/**
 * Answers `GET /api/inventory/products` and `GET /api/inventory/products/{id}` (unknown or gone id
 * → `404` problem detail). Returns the `Authorization` header of every catalog request it saw, and
 * `setStock(id, override)` / `setPrice(id, override)` to change a product's stock or price mid-test (the cart is in memory only, so a
 * test changes the stock and then navigates in-app instead of reloading).
 */
export async function mockInventory(
  page: Page,
  { stock = {}, prices = {} }: InventoryMockOptions = {},
) {
  const authorization: (string | undefined)[] = [];
  const overrides = new Map<string, StockOverride>(Object.entries(stock));
  const priceOverrides = new Map<string, PriceOverride>(Object.entries(prices));
  const products = () =>
    SEEDED_PRODUCTS.flatMap((product) => {
      const override = overrides.get(product.id);
      if (override === 'gone') return [];
      const price = priceOverrides.has(product.id) ? priceOverrides.get(product.id) : product.price;
      return [
        {
          ...product,
          availableQuantity: override ?? product.availableQuantity,
          price: price ?? null,
        },
      ];
    });

  await page.route('**/api/inventory/products**', async (route) => {
    const request = route.request();
    authorization.push(request.headers().authorization);
    const url = new URL(request.url());
    const match = /\/api\/inventory\/products\/([^/]+)$/.exec(url.pathname);
    const current = products();
    if (!match) {
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const offset = Number(url.searchParams.get('offset') ?? 0);
      return route.fulfill({
        json: {
          items: current.slice(offset, offset + limit),
          total: current.length,
          limit,
          offset,
        },
      });
    }
    const id = decodeURIComponent(match[1] ?? '');
    const product = current.find((item) => item.id === id);
    if (product) return route.fulfill({ json: product });
    return route.fulfill({
      status: 404,
      contentType: 'application/problem+json',
      body: JSON.stringify({ type: 'about:blank', title: 'Not Found', status: 404 }),
    });
  });

  return {
    authorization,
    setStock: (id: string, override: StockOverride) => {
      overrides.set(id, override);
    },
    setPrice: (id: string, override: PriceOverride) => {
      priceOverrides.set(id, override);
    },
  };
}
