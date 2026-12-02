import { delay, http, HttpResponse, type HttpHandler } from 'msw';

/**
 * MSW handlers for ecommerce-inventory, shaped exactly like `ecommerce-inventory/README.md`
 * ("Products API", see specs/002-catalog/contracts/inventory-api.md). The products are the
 * documented sample data.
 *
 * Usage: `server.use(...inventoryHandlers)` for the happy path, then
 * `server.use(inventoryError('list', 500))` to override one endpoint.
 */

const BASE = '*/api/inventory';

/** The URL each documented endpoint is served at (as the client sends it). */
export const inventoryUrls = {
  list: `${BASE}/products`,
  product: `${BASE}/products/:id`,
} as const;

export type InventoryEndpoint = keyof typeof inventoryUrls;

/** A list price as Inventory documents it (US-05), or `null` for a product without one. */
export type PriceFixture = { readonly amount: number; readonly currency: string } | null;

export interface ProductFixture {
  readonly id: string;
  readonly name: string;
  readonly availableQuantity: number;
  readonly price: PriceFixture;
}

const eur = (amount: number): PriceFixture => ({ amount, currency: 'EUR' });

/** The five seeded products, in id order, with the seeded EUR prices. */
export const productsFixture: readonly ProductFixture[] = [
  { id: 'SKU-001', name: 'Wireless Mouse', availableQuantity: 10, price: eur(24.99) },
  { id: 'SKU-002', name: 'Mechanical Keyboard', availableQuantity: 25, price: eur(89.9) },
  { id: 'SKU-003', name: 'USB-C Hub', availableQuantity: 100, price: eur(19.99) },
  { id: 'SKU-004', name: '27-inch Monitor', availableQuantity: 5, price: eur(229) },
  { id: 'SKU-005', name: 'Webcam HD', availableQuantity: 0, price: eur(49.5) },
];

/** A seeded product's fixture, for building overrides. */
function fixtureOf(id: string): ProductFixture {
  return (
    productsFixture.find((product) => product.id === id) ?? {
      id,
      name: 'Fake Product',
      availableQuantity: 1,
      price: eur(1),
    }
  );
}

function numberParam(url: URL, name: string, fallback: number): number {
  const value = Number(url.searchParams.get(name) ?? fallback);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

function listHandler(items: readonly ProductFixture[], total = items.length): HttpHandler {
  return http.get(inventoryUrls.list, ({ request }) => {
    const url = new URL(request.url);
    const limit = numberParam(url, 'limit', 20);
    const offset = numberParam(url, 'offset', 0);
    return HttpResponse.json({ items: items.slice(offset, offset + limit), total, limit, offset });
  });
}

function productHandler(items: readonly ProductFixture[]): HttpHandler {
  return http.get(inventoryUrls.product, ({ params }) => {
    const product = items.find((item) => item.id === params.id);
    if (product) return HttpResponse.json(product);
    return HttpResponse.json(
      {
        type: 'about:blank',
        title: 'Not Found',
        status: 404,
        detail: `Product ${String(params.id)} not found`,
        productId: params.id,
      },
      { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
    );
  });
}

/** The happy path for both Inventory endpoints US-02 consumes, serving `productsFixture`. */
export const inventoryHandlers: readonly HttpHandler[] = [
  listHandler(productsFixture),
  productHandler(productsFixture),
];

/**
 * Serves a custom catalog on both endpoints: `total` defaults to `items.length` (pass a larger
 * value to simulate a catalog bigger than what was loaded).
 */
export function catalogFixture(items: readonly ProductFixture[], total?: number): HttpHandler[] {
  return [listHandler(items, total), productHandler(items)];
}

/** Overrides one endpoint with an HTTP failure (e.g. `500` with `X-Request-Id: req-fake-1`). */
export function inventoryError(
  endpoint: InventoryEndpoint,
  status: number,
  headers?: Record<string, string>,
): HttpHandler {
  return http.get(inventoryUrls[endpoint], () =>
    HttpResponse.json(
      { type: 'about:blank', title: 'Error', status },
      { status, ...(headers ? { headers } : {}) },
    ),
  );
}

/** Overrides one endpoint with a body that breaks the contract (`availableQuantity` missing). */
export function inventoryInvalid(endpoint: InventoryEndpoint): HttpHandler {
  const broken = { id: 'SKU-001', name: 'Wireless Mouse' };
  return http.get(inventoryUrls[endpoint], () =>
    HttpResponse.json(
      endpoint === 'list' ? { items: [broken], total: 1, limit: 200, offset: 0 } : broken,
    ),
  );
}

/** Overrides one endpoint with a response that never arrives (for loading states). */
export function inventoryPending(endpoint: InventoryEndpoint): HttpHandler {
  return http.get(inventoryUrls[endpoint], async () => {
    await delay('infinite');
    return HttpResponse.json({});
  });
}

/**
 * Per-test stock overrides of `GET /products/{id}` for one product (US-03 revalidation). Other ids
 * fall through to the handlers registered before. Register them after the happy path, in a later
 * call (`server.use` puts the latest call first): `server.use(withStock('SKU-001', 3))`.
 */
function forProduct(id: string, respond: () => Response): HttpHandler {
  return http.get(inventoryUrls.product, ({ params }) =>
    params.id === id ? respond() : undefined,
  );
}

/** Serves `id` from the fixtures with its stock replaced by `availableQuantity`. */
export function withStock(id: string, availableQuantity: number, name?: string): HttpHandler {
  const fixture = fixtureOf(id);
  return forProduct(id, () =>
    HttpResponse.json({ ...fixture, name: name ?? fixture.name, availableQuantity }),
  );
}

/**
 * Serves `id` from the fixtures with its price replaced: a new price, or `null` for a product
 * without one. `withPrice('SKU-001', { amount: 10, currency: 'USD' })` makes a mixed-currency cart.
 */
export function withPrice(id: string, price: PriceFixture): HttpHandler {
  return forProduct(id, () => HttpResponse.json({ ...fixtureOf(id), price }));
}

/** Serves `id` with its seeded amount in US dollars: a cart with it holds two currencies. */
export function withOtherCurrency(id: string): HttpHandler {
  const { price } = fixtureOf(id);
  return withPrice(id, { amount: price?.amount ?? 1, currency: 'USD' });
}

/** Answers `404` for `id`: the product no longer exists. */
export function withProductGone(id: string): HttpHandler {
  return forProduct(id, () =>
    HttpResponse.json(
      { type: 'about:blank', title: 'Not Found', status: 404, detail: `Product ${id} not found` },
      { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
    ),
  );
}

/** Answers `status` for `id` (e.g. `500` with `X-Request-Id: req-fake-1`). */
export function withStockFailure(
  id: string,
  status: number,
  headers?: Record<string, string>,
): HttpHandler {
  return forProduct(id, () =>
    HttpResponse.json(
      { type: 'about:blank', title: 'Error', status },
      { status, ...(headers ? { headers } : {}) },
    ),
  );
}
