import { z } from 'zod';
import { isSupportedCurrency, type Money } from '@/shared/lib/money';
import { apiRequest } from '../client';

/**
 * ecommerce-inventory (`ecommerce-inventory/README.md`, "Products API"): the catalog behind the
 * gateway at `/api/inventory/products` (specs/002-catalog/contracts/inventory-api.md). The API is
 * public: calls send no `Authorization` header and a `401` never ends the session.
 */
export const inventoryPaths = {
  products: () => '/inventory/products',
  product: (id: string) => `/inventory/products/${encodeURIComponent(id)}`,
} as const;

/** How many products the Shop loads in its single request (assumption A-12). */
export const CATALOG_LOAD_LIMIT = 200;

/**
 * A product's list price as Inventory documents it (US-05, ADR 0008):
 * `{ "amount": 19.99, "currency": "EUR" }`, or `null` when the product has no price yet. Read it
 * only through `priceOf`.
 */
const listPriceSchema = z.object({ amount: z.number(), currency: z.string() });

/**
 * One product. `availableQuantity` is any JSON number: negative or fractional values are kept and
 * shown as "Availability unknown" (`stockStateOf`), never rejected. `price` is lenient: missing or
 * malformed, it parses as absent or `null`, so one bad price never breaks the Shop.
 */
export const productSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  availableQuantity: z.number(),
  price: listPriceSchema.nullable().optional().catch(null),
});
export type Product = z.infer<typeof productSchema>;

/**
 * The product's price as the storefront uses it, or `null` when it cannot be used: no price, an
 * amount that is not finite or not above 0, or a currency `Intl.NumberFormat` does not support.
 * The only code that knows Inventory's price field names. Never invents a price.
 */
export function priceOf(product: Pick<Product, 'price'>): Money | null {
  const price = product.price;
  if (!price) return null;
  const { amount, currency } = price;
  if (!Number.isFinite(amount) || amount <= 0 || !isSupportedCurrency(currency)) return null;
  return { amount, currency };
}

/** `200` of `GET /products`: one page of products in id order and the catalog size. */
export const productPageSchema = z.object({
  items: z.array(productSchema).readonly(),
  total: z.number().int().nonnegative(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type ProductPage = z.infer<typeof productPageSchema>;

/** `GET /api/inventory/products?limit=200&offset=0`: the first 200 products. Public, a safe read. */
export function listProducts(options: { signal?: AbortSignal } = {}): Promise<ProductPage> {
  return apiRequest(`${inventoryPaths.products()}?limit=${CATALOG_LOAD_LIMIT}&offset=0`, {
    schema: productPageSchema,
    auth: 'none',
    signal: options.signal,
  });
}

/**
 * `GET /api/inventory/products/{id}`: one product, the id URL-encoded. Public, a safe read; a `404`
 * is returned to the caller and never retried.
 */
export function getProduct(id: string, options: { signal?: AbortSignal } = {}): Promise<Product> {
  return apiRequest(inventoryPaths.product(id), {
    schema: productSchema,
    auth: 'none',
    signal: options.signal,
  });
}
