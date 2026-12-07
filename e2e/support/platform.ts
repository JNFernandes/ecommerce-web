import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { poll, PLATFORM_TIMEOUT_MS } from './poll';

/**
 * A small client for the real platform behind the gateway, used only to set up preconditions
 * (register, sign in, read the catalog, place or cancel an order) and to read outcomes. Every
 * endpoint and field is documented in the service READMEs (ecommerce-identity, -orders,
 * -inventory, -notifications); every response is validated with zod.
 *
 * Rules (constitution II, X and the reliability rules): every request has a timeout; only a `429`
 * on register or sign-in is retried (the request was refused, not processed); order mutations
 * are never retried. Nothing here logs: errors name the method, path and status, never a body,
 * token, email or password.
 */

export const BASE_URL = (process.env.E2E_BASE_URL ?? 'http://localhost:8090').replace(/\/$/, '');

const REQUEST_TIMEOUT_MS = 15_000;

/** A new test user's sign-in details. The password is only ever sent to Identity. */
export interface Credentials {
  readonly email: string;
  readonly name: string;
  readonly password: string;
}

/**
 * One strong password per run (this module is loaded once per worker): 24 random bytes, well
 * inside Identity's 10–128 characters and never equal to an email.
 */
const RUN_PASSWORD = `E2e-${randomBytes(24).toString('base64url')}`;

/** Fresh, unique details: `e2e-<timestamp>-<random>@example.com` (reserved domain, RFC 2606). */
export function newCredentials(label = 'Customer'): Credentials {
  const suffix = `${String(Date.now())}-${randomBytes(4).toString('hex')}`;
  return { email: `e2e-${suffix}@example.com`, name: `E2E ${label}`, password: RUN_PASSWORD };
}

/** The administrator from ADMIN_EMAIL and ADMIN_PASSWORD, or `null` when either is missing. */
export function adminCredentials(): Credentials | null {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return null;
  return { email, name: process.env.ADMIN_NAME ?? 'Administrator', password };
}

/** A failed call: method, path and status only. */
export class PlatformError extends Error {
  constructor(
    readonly method: string,
    readonly path: string,
    readonly status: number,
  ) {
    super(`${method} ${path} answered ${String(status)}`);
    this.name = 'PlatformError';
  }
}

interface CallOptions {
  readonly method?: 'GET' | 'POST';
  readonly token?: string;
  readonly body?: unknown;
}

async function call(path: string, { method = 'GET', token, body }: CallOptions = {}) {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token !== undefined) headers.authorization = `Bearer ${token}`;
  return fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? null : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

async function json<T>(
  path: string,
  schema: z.ZodType<T>,
  options: CallOptions & { readonly expect?: readonly number[] } = {},
): Promise<T> {
  const response = await call(path, options);
  const expected = options.expect ?? [200];
  if (!expected.includes(response.status)) {
    throw new PlatformError(options.method ?? 'GET', path, response.status);
  }
  return schema.parse(await response.json());
}

/**
 * Sends a public auth request until it is not rate limited. The gateway allows 10 auth calls a
 * minute per client IP (burst 5) and Identity 5 registrations a minute, and every test registers
 * its own user, so a `429` is expected on a full run: it is retried with the polling intervals
 * for up to 90 s (a full rate-limit window and a half). Any other status is returned as is.
 */
async function untilNotRateLimited(path: string, body: unknown): Promise<Response> {
  let last: Response | undefined;
  await poll(
    async () => {
      last = await call(path, { method: 'POST', body });
      return last.status;
    },
    `POST ${path} kept answering 429 (rate limited)`,
    90_000,
  ).not.toBe(429);
  if (!last) throw new Error(`POST ${path} was never sent`);
  return last;
}

const registeredSchema = z.object({
  id: z.string(),
  customerId: z.string().optional(),
  email: z.string(),
  roles: z.array(z.string()),
});

/** `POST /api/identity/auth/register`: a new ACTIVE CUSTOMER. */
export async function register(credentials: Credentials) {
  const path = '/api/identity/auth/register';
  const response = await untilNotRateLimited(path, credentials);
  if (response.status !== 201) throw new PlatformError('POST', path, response.status);
  return registeredSchema.parse(await response.json());
}

const tokensSchema = z.object({ accessToken: z.string(), tokenType: z.literal('Bearer') });

/** `POST /api/identity/auth/login`: the access token (kept in memory by the caller only). */
export async function login({ email, password }: Credentials): Promise<string> {
  const path = '/api/identity/auth/login';
  const response = await untilNotRateLimited(path, { email, password });
  if (response.status !== 200) throw new PlatformError('POST', path, response.status);
  return tokensSchema.parse(await response.json()).accessToken;
}

const productSchema = z.object({
  id: z.string(),
  name: z.string(),
  availableQuantity: z.number().int(),
  price: z.object({ amount: z.number(), currency: z.string() }).nullable(),
});
export type Product = z.infer<typeof productSchema>;

const productPageSchema = z.object({ items: z.array(productSchema), total: z.number().int() });

/** `GET /api/inventory/products`: the whole catalog (public). */
export async function catalog(): Promise<Product[]> {
  return (await json('/api/inventory/products?limit=200', productPageSchema)).items;
}

/** A product of the catalog by id, failing clearly when the seed is missing. */
export function productById(products: readonly Product[], id: string): Product {
  const product = products.find((candidate) => candidate.id === id);
  if (!product) throw new Error(`The catalog has no ${id}: is the inventory seed loaded?`);
  return product;
}

/** In-stock products with a price, cheapest first: what a test can order. */
export function orderable(products: readonly Product[]): Product[] {
  return products
    .filter((product) => product.availableQuantity > 0 && product.price !== null)
    .sort((a, b) => (a.price?.amount ?? 0) - (b.price?.amount ?? 0));
}

/**
 * The cheapest orderable products with at least `quantity` in stock, so a test changes stock as
 * little as possible. Fails clearly when the stock has run out (re-seed the stack).
 */
export function pickProducts(products: readonly Product[], count: number, quantity = 1): Product[] {
  const picked = orderable(products).filter((product) => product.availableQuantity >= quantity);
  if (picked.length < count) {
    throw new Error(
      `Only ${String(picked.length)} product(s) have ${String(quantity)} in stock; re-seed the stack.`,
    );
  }
  return picked.slice(0, count);
}

const placedSchema = z.object({ orderId: z.string() });

/**
 * `POST /api/orders` for the token's customer, at the catalog price. Orders learns about a new
 * customer from Identity's `identity.user-registered` event, so right after registering it may
 * answer `404` "unknown customer" (ecommerce-orders README): nothing was created, so that answer
 * alone is sent again until Orders knows the customer. Any other answer is final: an order that
 * may have been placed is never sent twice.
 */
export async function placeOrder(
  token: string,
  lines: readonly { readonly product: Product; readonly quantity: number }[],
): Promise<string> {
  const path = '/api/orders';
  const items = lines.map(({ product, quantity }) => {
    if (!product.price) throw new Error(`${product.id} has no price`);
    return { productId: product.id, quantity, unitPrice: product.price.amount };
  });
  let last: Response | undefined;
  await poll(async () => {
    last = await call(path, { method: 'POST', token, body: { items } });
    return last.status;
  }, 'Orders never learned about the new customer (POST /api/orders kept answering 404)').not.toBe(
    404,
  );
  if (last?.status !== 201) throw new PlatformError('POST', path, last?.status ?? 0);
  return placedSchema.parse(await last.json()).orderId;
}

/** `POST /api/orders/{id}/cancel`: cancels the caller's own PENDING order. Never retried. */
export async function cancelOrder(token: string, orderId: string): Promise<void> {
  const path = `/api/orders/${encodeURIComponent(orderId)}/cancel`;
  const response = await call(path, { method: 'POST', token });
  if (response.status !== 200) throw new PlatformError('POST', path, response.status);
}

const orderSchema = z.object({
  orderId: z.string(),
  customerId: z.string(),
  status: z.string(),
  cancellationReason: z.string().nullable(),
});

const orderAnswerSchema = z.object({
  data: z.object({ order: orderSchema.nullable() }).nullable(),
});

const ORDER_QUERY = `query E2eOrder($orderId: ID!) {
  order(orderId: $orderId) { orderId customerId status cancellationReason }
}`;

/** One order from the read model (`null` until projected, or when it is not the caller's). */
export async function readOrder(token: string, orderId: string) {
  const answer = await json('/api/graphql', orderAnswerSchema, {
    method: 'POST',
    token,
    body: { query: ORDER_QUERY, variables: { orderId } },
  });
  return answer.data?.order ?? null;
}

/** Polls the read model until the order has `status` (60 s). */
export async function waitForOrderStatus(token: string, orderId: string, status: string) {
  await poll(
    async () => (await readOrder(token, orderId))?.status ?? 'NOT_PROJECTED',
    `order ${orderId.slice(0, 8)} never became ${status}`,
    PLATFORM_TIMEOUT_MS,
  ).toBe(status);
}

const notificationsSchema = z.object({
  items: z.array(z.object({ id: z.string(), orderId: z.string().nullable(), type: z.string() })),
  total: z.number().int(),
});

/** `GET /api/notifications` for the caller, optionally for one order. */
export async function notifications(token: string, orderId?: string) {
  const query = orderId ? `?orderId=${encodeURIComponent(orderId)}&limit=100` : '?limit=100';
  return json(`/api/notifications${query}`, notificationsSchema, { token });
}

/** A registered customer with a token for API setup. */
export interface Customer {
  readonly credentials: Credentials;
  readonly customerId: string;
  readonly token: string;
}

/** Registers a fresh customer and signs them in through the API. */
export async function newCustomer(label?: string): Promise<Customer> {
  const credentials = newCredentials(label);
  const registered = await register(credentials);
  if (!registered.customerId) throw new Error('Registration returned no customerId');
  return { credentials, customerId: registered.customerId, token: await login(credentials) };
}

/** The stack answers: the web app through the gateway, and the catalog behind it. */
export async function stackIsReady(): Promise<boolean> {
  try {
    const [web, products] = await Promise.all([
      fetch(`${BASE_URL}/healthz`, { signal: AbortSignal.timeout(5_000) }),
      fetch(`${BASE_URL}/api/inventory/products?limit=1`, { signal: AbortSignal.timeout(5_000) }),
    ]);
    return web.ok && products.ok;
  } catch {
    return false;
  }
}
