# Contract: Inventory catalog as consumed by ecommerce-web

Sources (read 2026-12-01): `ecommerce-inventory/README.md` ("Products API"),
`ecommerce-inventory/specs/004-products-api/contracts/products-api.md`,
`ecommerce-infra/gateway/dynamic/routes.yml` (router `inventory`: `/api/inventory/products[/...]`,
prefix `/api/inventory` stripped). Only these two calls are made. Both are public: no
`Authorization` header (`auth: 'none'`), no request id sent (A-02).

## `listProducts`

```ts
/** GET /api/inventory/products?limit=200&offset=0 — the first 200 products in id order. */
function listProducts(options?: { signal?: AbortSignal }): Promise<ProductPage>;
```

- Path: `inventoryPaths.products()` + `?limit=200&offset=0` (existing helper in
  `src/shared/api/services/inventory.ts`; the limit is a module constant `CATALOG_LOAD_LIMIT = 200`).
- `200` body (validated by `productPageSchema`):

  ```json
  {
    "items": [{ "id": "SKU-001", "name": "Wireless Mouse", "availableQuantity": 10 }],
    "total": 5,
    "limit": 200,
    "offset": 0
  }
  ```

- Errors as consumed: `400` (cannot happen with the fixed parameters; treated as error state),
  `500`, network, timeout, `502/503/504` (retried twice by the client, then error state),
  invalid body → `INVALID_RESPONSE` error state. Bodies are never read for display.

## `getProduct`

```ts
/** GET /api/inventory/products/{id} — one product; `id` is URL-encoded. */
function getProduct(id: string, options?: { signal?: AbortSignal }): Promise<Product>;
```

- Path: `inventoryPaths.product(id)` (`encodeURIComponent`).
- `200` body validated by `productSchema`:
  `{ "id": "SKU-003", "name": "USB-C Hub", "availableQuantity": 100 }`.
- `404` (problem detail, carries the id in `detail`/`productId`) → **not found** view; body ignored.
- `400` (encoded slash refused by the HTTP server, default error body) → **not found** view.
- Anything else → error view with Retry.

## Schemas (`src/shared/api/services/inventory.ts`)

```ts
export const productSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  availableQuantity: z.number(),
});
export const productPageSchema = z.object({
  items: z.array(productSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type Product = z.infer<typeof productSchema>;
export type ProductPage = z.infer<typeof productPageSchema>;
```

## Contract test fixtures (`src/shared/test/handlers/inventory.ts`)

The five seeded products from the Inventory README (sample data, no personal data):

| id      | name                | availableQuantity |
| ------- | ------------------- | ----------------- |
| SKU-001 | Wireless Mouse      | 10                |
| SKU-002 | Mechanical Keyboard | 25                |
| SKU-003 | USB-C Hub           | 100               |
| SKU-004 | 27-inch Monitor     | 5                 |
| SKU-005 | Webcam HD           | 0                 |

Handlers: `inventoryHandlers` (list honours `limit`/`offset`; product by exact id, `404` problem
detail otherwise), `catalogFixture(items, total?)` for custom lists (empty catalog, 30 products for
paging, 250 total for truncation, odd quantities `-1`/`2.5`), `inventoryError(endpoint, status,
headers?)` (e.g. `500` with `X-Request-Id: req-fake-1`), `inventoryInvalid(endpoint)` (missing
`availableQuantity`), `inventoryPending(endpoint)` (`delay('infinite')`).

## Not used / not assumed

No price, currency, image, category, description, search, filter or sort parameter exists; none is
sent or read (A-04, A-09, new A-12). CORS is irrelevant (single origin through the gateway).
